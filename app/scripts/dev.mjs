import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const python = process.env.PYTHON || 'python'

// 端口与健康检查参数统一来自项目根目录的 config.yaml（server 段）。
// 这里只读取少量标量键，保持零依赖；环境变量 API_PORT 仍具有最高优先级。
function readServerConfig() {
  const fallback = { preferredPort: 8000, fallbackStart: 8100, fallbackCount: 20, healthAttempts: 150, healthIntervalMs: 100, healthTimeoutMs: 1500 }
  try {
    const text = fs.readFileSync(path.join(root, 'config.yaml'), 'utf8')
    const scalar = (key, current) => {
      const match = text.match(new RegExp(`^\\s*${key}:\\s*(\\d+)\\s*$`, 'm'))
      return match ? Number(match[1]) : current
    }
    return {
      preferredPort: scalar('preferred_port', fallback.preferredPort),
      fallbackStart: scalar('fallback_port_start', fallback.fallbackStart),
      fallbackCount: scalar('fallback_port_count', fallback.fallbackCount),
      healthAttempts: scalar('attempts', fallback.healthAttempts),
      healthIntervalMs: scalar('interval_ms', fallback.healthIntervalMs),
      healthTimeoutMs: scalar('timeout_ms', fallback.healthTimeoutMs),
    }
  } catch {
    return fallback
  }
}

const serverConfig = readServerConfig()
const preferredPort = Number(process.env.API_PORT || serverConfig.preferredPort)
const portCandidates = [preferredPort, ...Array.from({ length: serverConfig.fallbackCount }, (_, index) => serverConfig.fallbackStart + index)]

function isPortFree(port) {
  return new Promise(resolve => {
    const server = net.createServer()
    server.unref()
    server.on('error', () => resolve(false))
    server.listen(port, '127.0.0.1', () => {
      server.close(() => resolve(true))
    })
  })
}

async function findAvailablePort() {
  for (const port of portCandidates) {
    if (Number.isInteger(port) && port > 0 && port < 65536 && await isPortFree(port)) return port
  }
  throw new Error('没有可用的后端端口，请关闭部分本地服务后重试')
}

const backendPort = await findAvailablePort()
if (backendPort !== preferredPort) {
  console.log(`端口 ${preferredPort} 已被其他服务占用，本次后端改用 ${backendPort}`)
}

const childEnv = { ...process.env, API_PORT: String(backendPort) }
const backend = spawn(python, ['-m', 'uvicorn', 'backend.main:app', '--host', '0.0.0.0', '--port', String(backendPort)], {
  cwd: root,
  stdio: 'inherit',
  env: childEnv,
})
let vite
let stopping = false

function stop(code = 0) {
  if (stopping) return
  stopping = true
  if (vite && !vite.killed) vite.kill()
  if (!backend.killed) backend.kill()
  setTimeout(() => process.exit(code), 150).unref()
}

backend.on('error', error => { console.error('无法启动 Python 后端：', error.message); stop(1) })
backend.on('exit', code => { if (!stopping && code) { console.error(`后端意外退出（${code}）`); stop(code) } })
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())

for (let attempt = 0; attempt < serverConfig.healthAttempts; attempt += 1) {
  if (backend.exitCode !== null) stop(backend.exitCode || 1)
  try {
    const response = await fetch(`http://127.0.0.1:${backendPort}/api/health`, { signal: AbortSignal.timeout(serverConfig.healthTimeoutMs) })
    if (response.ok) break
  } catch { /* backend is still starting */ }
  await new Promise(resolve => setTimeout(resolve, serverConfig.healthIntervalMs))
  if (attempt === serverConfig.healthAttempts - 1) {
    console.error(`等待后端启动超时：http://127.0.0.1:${backendPort}/api/health 未正常响应`)
    stop(1)
  }
}

if (!stopping) {
  const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  vite = spawn(process.execPath, [viteBin, ...process.argv.slice(2)], { cwd: root, stdio: 'inherit', env: childEnv })
  vite.on('error', error => { console.error('无法启动前端：', error.message); stop(1) })
  vite.on('exit', code => stop(code || 0))
}
