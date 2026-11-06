import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, LockKeyhole, ShieldCheck, UserRound } from 'lucide-react'
import { api, saveSession } from '@/lib/api'
import Brand from '@/components/Brand'
import Button from '@/components/ui/ActionButton'
import Mascot from '@/components/ui/Mascot'

type AuthStatus = { required: boolean; initialized: boolean; username?: string }

export default function LoginPage({ onLogin }: { onLogin: (account: string, remember: boolean) => void }) {
  const [status, setStatus] = useState<AuthStatus | null>(null)
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [initPassword, setInitPassword] = useState('')
  const [initConfirm, setInitConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // 发布包的 config.yaml 不含密码：首次启动在这里初始化
  useEffect(() => { api.authStatus().then(setStatus).catch(() => setStatus(null)) }, [])
  const initMode = !!status && status.required && !status.initialized

  const finish = (token: string, username: string) => {
    saveSession(token, username, remember)
    onLogin(username, remember)
  }

  const submitInit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (initPassword.length < 6) {
      setError('密码至少 6 位')
      return
    }
    if (initPassword !== initConfirm) {
      setError('两次输入的密码不一致')
      return
    }
    setLoading(true)
    try {
      const result = await api.initAuth(initPassword)
      finish(result.token, result.username || status?.username || 'teacher')
    } catch (err) {
      setError(err instanceof Error ? err.message : '设置失败，请稍后重试')
      setLoading(false)
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (!account.trim() || !password) {
      setError('请输入账号和密码')
      return
    }
    setLoading(true)
    try {
      const result = await api.login({ username: account.trim(), password })
      finish(result.token, result.username || account.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请稍后重试')
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf6f0] px-5 py-10">
      <div className="w-full max-w-[860px] overflow-hidden rounded-3xl bg-white shadow-[0_12px_40px_rgba(0,0,0,0.06)] ring-1 ring-slate-900/[0.04] md:flex">
        {/* 左侧：小阅陪伴面板（桌面端） */}
        <div className="hidden w-[46%] flex-col justify-between bg-gradient-to-b from-[#fdeef3] via-[#f4ecfa] to-[#e6f4ed] p-8 md:flex">
          <Brand />
          <div className="relative mx-auto flex h-52 w-52 items-center justify-center rounded-full bg-white/80 shadow-[0_16px_36px_rgba(15,23,42,0.08)] ring-1 ring-slate-900/[0.05]">
            <Mascot pose="idle" className="h-40" />
            <span className="absolute -right-3 top-4 rounded-full rounded-bl-sm bg-white px-3 py-1.5 text-[11px] font-medium text-slate-600 shadow-sm ring-1 ring-slate-900/[0.05]">今天也一起加油批改吧</span>
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-800">让每一份认真都被看见</p>
            <p className="mt-1.5 text-xs leading-5 text-slate-400">AI 批改助手「小阅」陪你完成每一次批改：<br />选择题本地识别，填空与作文一次评分。</p>
          </div>
        </div>
        {/* 右侧：登录 / 首次初始化表单 */}
        <div className="flex-1 p-9">
          <div className="flex flex-col items-center text-center">
            <div className="md:hidden"><Brand /></div>
            {initMode ? <>
              <span className="mt-8 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-medium text-amber-600 md:mt-16"><ShieldCheck size={13} />首次使用</span>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">设置登录密码</h1>
              <p className="mt-2 text-sm text-slate-500">为账号 <b className="font-mono text-slate-700">{status?.username}</b> 创建密码，之后用它登录</p>
            </> : <>
              <h1 className="mt-8 text-2xl font-semibold tracking-tight text-slate-950 md:mt-16">欢迎回来</h1>
              <p className="mt-2 text-sm text-slate-500">登录后继续批改工作</p>
            </>}
          </div>
          {initMode ? <form onSubmit={submitInit} className="mt-8 space-y-4">
            <div className="relative">
              <LockKeyhole size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input autoFocus autoComplete="new-password" aria-label="新密码" type={showPassword ? 'text' : 'password'} value={initPassword} onChange={event => setInitPassword(event.target.value)} className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-12 text-sm outline-none transition focus:border-[#b2556e] focus:ring-4 focus:ring-[#b2556e]/10" placeholder="新密码（至少 6 位）" />
              <button type="button" aria-label={showPassword ? '隐藏密码' : '显示密码'} onClick={() => setShowPassword(value => !value)} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            </div>
            <div className="relative">
              <LockKeyhole size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input autoComplete="new-password" aria-label="确认新密码" type={showPassword ? 'text' : 'password'} value={initConfirm} onChange={event => setInitConfirm(event.target.value)} className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm outline-none transition focus:border-[#b2556e] focus:ring-4 focus:ring-[#b2556e]/10" placeholder="确认新密码" />
            </div>
            {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-600">{error}</p>}
            <Button type="submit" loading={loading} className="h-12 w-full">完成设置并登录{!loading && <ArrowRight size={16} />}</Button>
          </form> : <form onSubmit={submit} className="mt-8 space-y-4">
            <div className="relative">
              <UserRound size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input autoComplete="username" aria-label="教师账号" value={account} onChange={event => setAccount(event.target.value)} className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm outline-none transition focus:border-[#b2556e] focus:ring-4 focus:ring-[#b2556e]/10" placeholder="教师账号" />
            </div>
            <div className="relative">
              <LockKeyhole size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input autoComplete="current-password" aria-label="登录密码" type={showPassword ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-12 text-sm outline-none transition focus:border-[#b2556e] focus:ring-4 focus:ring-[#b2556e]/10" placeholder="登录密码" />
              <button type="button" aria-label={showPassword ? '隐藏密码' : '显示密码'} onClick={() => setShowPassword(value => !value)} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-500">
              <input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-[#b2556e]" />保持登录
            </label>
            {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-600">{error}</p>}
            <Button type="submit" loading={loading} className="h-12 w-full">登录{!loading && <ArrowRight size={16} />}</Button>
          </form>}
          <p className="mt-5 text-center text-[11px] text-slate-400">{initMode ? '密码以加密形式保存在本机，不会出现在任何配置文件里' : '忘记密码？请联系部署者修改 config.yaml 或重置数据'}</p>
        </div>
      </div>
    </main>
  )
}
