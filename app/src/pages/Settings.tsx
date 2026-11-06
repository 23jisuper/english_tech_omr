import { useEffect, useState, type FormEvent } from 'react'
import { Check, CheckCircle2, FileText, KeyRound, PlugZap, RotateCcw, Save, XCircle } from 'lucide-react'
import type { AppSettings, Health, ModelTestResult, PromptKey, RecognitionPrompts } from '@/types'
import { api } from '@/lib/api'
import Button from '@/components/ui/ActionButton'
import FormField, { inputClassName } from '@/components/ui/FormField'

const EMPTY_PROMPTS: RecognitionPrompts = { common: '', fill: '', essay: '' }
const PROMPT_TABS: { key: PromptKey; label: string; title: string; description: string }[] = [
  { key: 'common', label: '通用规则', title: '全局识别与题号约束', description: '控制跨页读取、三模块边界、印刷题号与低置信度处理。' },
  { key: 'fill', label: '二、填空题', title: '填空题提取 Prompt', description: '控制手写英文转写、划改内容与原始拼写保留。' },
  { key: 'essay', label: '三、书面表达', title: '书面表达提取 Prompt', description: '控制作文转写、换行保留、建议评分与反馈方式。' },
]

type Tab = 'connection' | 'prompts'
const PAGE_TABS: { key: Tab; label: string }[] = [
  { key: 'connection', label: '模型连接' },
  { key: 'prompts', label: '识别提示词' },
]

export default function Settings({ health, onSaved }: { health: Health | null; onSaved: () => void }) {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [tab, setTab] = useState<Tab>('connection')
  const [activeModel, setActiveModel] = useState('')
  const [prompts, setPrompts] = useState<RecognitionPrompts>(EMPTY_PROMPTS)
  const [activePrompt, setActivePrompt] = useState<PromptKey>('common')
  const [baseUrl, setBaseUrl] = useState('')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [timeoutSec, setTimeoutSec] = useState(120)
  const [savedMask, setSavedMask] = useState('')
  const [connectionDirty, setConnectionDirty] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [result, setResult] = useState<ModelTestResult | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const applyConnection = (data: AppSettings) => {
    setBaseUrl(data.connection.baseUrl)
    setModel(data.connection.model)
    setTimeoutSec(data.connection.timeout || 120)
    setApiKey('')
    setSavedMask(data.connection.apiKeyMasked)
    setConnectionDirty(false)
  }

  useEffect(() => {
    api.settings().then(data => {
      setSettings(data)
      setActiveModel(data.activeModel)
      setPrompts(data.prompts)
      applyConnection(data)
    }).catch(reason => setError(reason instanceof Error ? reason.message : '设置读取失败')).finally(() => setLoading(false))
  }, [])

  const connectionReady = Boolean(baseUrl.trim() && model.trim() && (apiKey.trim() || savedMask))

  const save = async () => {
    if (connectionDirty && !connectionReady) {
      setError('请完整填写 Base URL、模型名称与 API Key；已保存过密钥时留空即可沿用')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const saved = await api.saveSettings({
        activeModel: connectionDirty && model.trim() ? model.trim() : activeModel,
        prompts,
        connection: connectionDirty ? { baseUrl: baseUrl.trim(), apiKey: apiKey.trim(), model: model.trim(), timeout: timeoutSec } : undefined,
      })
      setSettings(saved)
      setActiveModel(saved.activeModel)
      setPrompts(saved.prompts)
      applyConnection(saved)
      setNotice(saved.connection.configured ? '模型连接已保存，批改将使用该配置' : '提示词已保存，将用于下一次批改')
      onSaved()
    } catch (reason) { setError(reason instanceof Error ? reason.message : '设置保存失败') } finally { setSaving(false) }
  }

  const test = async (event: FormEvent) => {
    event.preventDefault()
    setTesting(true)
    setResult(null)
    setError('')
    setNotice('')
    try {
      setResult(await api.testModel({
        baseUrl: baseUrl.trim() || undefined,
        apiKey: apiKey.trim() || undefined,
        model: (model.trim() || activeModel) || undefined,
        timeout: timeoutSec || undefined,
      }))
    } catch (reason) { setError(reason instanceof Error ? reason.message : '模型连接测试失败') } finally { setTesting(false) }
  }

  const promptTab = PROMPT_TABS.find(item => item.key === activePrompt) || PROMPT_TABS[0]

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-20 lg:pb-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-950">模型与设置</h1>
          <p className="mt-2 text-xs text-slate-400">选择题由本地 OMR 识别；AI 通过下方连接配置处理填空题与书面表达。</p>
        </div>
        <Button onClick={save} loading={saving} disabled={loading || !settings} icon={<Save size={16} />}>保存设置</Button>
      </div>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-3 text-xs leading-5 text-rose-600"><XCircle size={16} className="mt-0.5 shrink-0" />{error}</div>}
      {notice && <div className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs text-emerald-700"><CheckCircle2 size={16} />{notice}</div>}

      <div className="flex w-fit gap-1 rounded-xl bg-slate-100 p-1">
        {PAGE_TABS.map(item => (
          <button key={item.key} type="button" onClick={() => setTab(item.key)}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition ${tab === item.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'connection' && <section className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><KeyRound size={19} /></div>
            <div><h2 className="text-sm font-semibold">模型连接</h2><p className="mt-1 text-xs text-slate-400">Base URL 与密钥保存在本机数据库，服务端环境变量仅作兜底</p></div>
          </div>
          <span className={`w-fit rounded-full px-3 py-1.5 text-xs font-medium ${health?.aiConfigured ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{health?.aiConfigured ? '服务已就绪' : '等待连接配置'}</span>
        </div>
        <div className="p-6">
          <form onSubmit={test} className="grid gap-4 sm:grid-cols-2">
            <FormField label="API Base URL" className="sm:col-span-2">
              <input value={baseUrl} onChange={event => { setBaseUrl(event.target.value); setConnectionDirty(true) }} disabled={loading}
                className={`${inputClassName} font-mono text-xs`} placeholder="例如 https://open.bigmodel.cn/api/paas/v4" />
            </FormField>
            <FormField label="模型名称">
              <input value={model} onChange={event => { setModel(event.target.value); setConnectionDirty(true) }} disabled={loading}
                className={`${inputClassName} font-mono text-xs`} placeholder="例如 glm-4v" />
            </FormField>
            <FormField label="超时（秒）">
              <input type="number" min={1} max={300} value={timeoutSec} onChange={event => { setTimeoutSec(Number(event.target.value)); setConnectionDirty(true) }} disabled={loading} className={inputClassName} />
            </FormField>
            <FormField label="API Key" className="sm:col-span-2" hint={savedMask ? `已保存 ${savedMask}，留空沿用` : ''}>
              <input type="password" autoComplete="new-password" value={apiKey} onChange={event => { setApiKey(event.target.value); setConnectionDirty(true) }} disabled={loading}
                className={`${inputClassName} font-mono text-xs`} placeholder={savedMask ? '留空沿用已保存的密钥' : 'sk-…'} />
            </FormField>
            <div className="flex items-center gap-3 sm:col-span-2">
              <Button type="submit" loading={testing} disabled={loading} icon={<PlugZap size={16} />}>{testing ? '正在真实请求模型…' : '测试连接'}</Button>
              <span className="text-[11px] leading-5 text-slate-400">发送一张极小测试图片，验证连接、鉴权与多模态输入；测试不会保存密钥。</span>
            </div>
          </form>

          {result && <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/70 p-4"><div className="flex items-center gap-2 text-xs font-semibold text-emerald-700"><CheckCircle2 size={16} />{result.message}</div><p className="mt-2 text-[11px] text-emerald-600">模型 {result.model} · 响应 {result.latencyMs} ms · 返回 {result.response}</p></div>}

          {settings && settings.configuredModels.length > 0 && (
            <div className="mt-6 border-t border-slate-100 pt-4">
              <p className="text-xs font-medium text-slate-500">也可切换到服务端已配置的模型</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {settings.configuredModels.map(name => (
                  <button type="button" key={name} onClick={() => { setActiveModel(name); setResult(null) }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-xs transition ${activeModel === name ? 'border-slate-800 bg-slate-900 text-white' : 'border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50'}`}>
                    {activeModel === name && <Check size={12} />}{name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="mt-4 text-[11px] text-slate-400">当前生效：<b className="font-mono font-medium text-slate-600">{settings?.activeModel || '未配置'}</b>，切换后点击右上角“保存设置”生效。</p>
        </div>
      </section>}

      {tab === 'prompts' && <section className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><FileText size={19} /></div>
            <div><h2 className="text-sm font-semibold">识别提示词</h2><p className="mt-1 text-xs text-slate-400">仅用于 AI 识别填空题与书面表达</p></div>
          </div>
          <Button type="button" variant="ghost" size="sm" disabled={!settings} onClick={() => { if (settings) setPrompts({ ...settings.defaultPrompts }); setNotice('已恢复默认提示词，点击“保存设置”后生效') }} icon={<RotateCcw size={14} />}>恢复默认</Button>
        </div>
        <div className="grid lg:grid-cols-[210px_minmax(0,1fr)]">
          <div className="flex gap-2 overflow-x-auto border-b border-slate-100 bg-slate-50/50 p-3 lg:flex-col lg:overflow-visible lg:border-b-0 lg:border-r lg:p-4">
            {PROMPT_TABS.map(item => <button type="button" key={item.key} onClick={() => setActivePrompt(item.key)} className={`shrink-0 rounded-xl px-4 py-3 text-left text-xs font-medium transition lg:w-full ${activePrompt === item.key ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:bg-white/70 hover:text-slate-800'}`}>{item.label}</button>)}
            <div className="mt-2 hidden rounded-xl bg-slate-100/70 p-3 text-[10px] leading-5 text-slate-400 lg:block">题目清单、评分细则和 JSON 输出协议由系统自动组装，无需重复填写。</div>
          </div>
          <div className="p-5 sm:p-6">
            <div className="mb-4"><h3 className="text-sm font-semibold text-slate-800">{promptTab.title}</h3><p className="mt-1.5 text-xs leading-5 text-slate-400">{promptTab.description}</p></div>
            <textarea aria-label={promptTab.title} value={prompts[activePrompt]} onChange={event => setPrompts(current => ({ ...current, [activePrompt]: event.target.value }))} disabled={loading || !settings} rows={10} className="min-h-64 w-full resize-y rounded-xl border border-slate-200 bg-slate-50/40 p-4 font-mono text-xs leading-6 text-slate-700 outline-none transition placeholder:text-slate-300 focus:border-slate-400 focus:bg-white focus:ring-4 focus:ring-slate-100 disabled:opacity-50" placeholder="输入该部分的提取规则…" />
            <div className="mt-3 flex items-center justify-between text-[10px] text-slate-400"><span>修改仅影响下一次识别，不会变更历史成绩</span><span>{prompts[activePrompt].length} 字</span></div>
          </div>
        </div>
      </section>}
    </div>
  )
}
