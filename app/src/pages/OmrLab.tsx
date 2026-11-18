import { useEffect, useRef, useState } from 'react'
import { AlertCircle, ArrowRight, CheckCircle2, FileImage, ImagePlus, Loader2, ShieldAlert, X } from 'lucide-react'
import { api } from '@/lib/api'
import type { OmrQuestionResult, OmrTestResult } from '@/types'

const MAX_FILE_SIZE = 15 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const DEFAULT_NUMBERS = '1-15,21-43,55-82'
const TEMPLATE_OPTIONS = [
  { key: 'english-standard-v1', label: '英语标准答题卡 v1', hint: '当前模板支持题号 1–15、21–43、55–82。' },
  { key: 'english-standard-v2', label: '英语期中答题卡 v2（八年级）', hint: '当前模板支持题号 1–15、21–43、55–82；1–15 为三选项，73–82 为七选项。' },
]

const statusMeta: Record<OmrQuestionResult['status'], { label: string; className: string }> = {
  answered: { label: '已作答', className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
  blank: { label: '空答', className: 'bg-blue-50 text-blue-700 border-blue-100' },
  multiple: { label: '多涂', className: 'bg-rose-50 text-rose-700 border-rose-100' },
  ambiguous: { label: '存疑', className: 'bg-amber-50 text-amber-700 border-amber-100' },
  missing: { label: '无坐标', className: 'bg-purple-50 text-purple-700 border-purple-100' },
}

function Preview({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [url] = useState(() => URL.createObjectURL(file))
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="relative bg-slate-100 p-3">
        <img src={url} alt="待识别答题卡" className="max-h-[420px] w-full rounded-xl object-contain" />
        <button type="button" onClick={onRemove} aria-label="移除图片" className="absolute right-5 top-5 rounded-full bg-white/90 p-2 text-slate-500 shadow-sm hover:text-rose-600"><X size={16} /></button>
      </div>
      <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs">
        <span className="truncate font-medium text-slate-600">{file.name}</span>
        <span className="ml-3 shrink-0 text-slate-400">{(file.size / 1024 / 1024).toFixed(2)} MB</span>
      </div>
    </div>
  )
}

function SummaryCard({ label, value, tone = 'text-slate-900' }: { label: string; value: string | number; tone?: string }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-[11px] text-slate-400">{label}</p><p className={`mt-2 text-2xl font-semibold ${tone}`}>{value}</p></div>
}

function ResultRow({ result }: { result: OmrQuestionResult }) {
  const meta = statusMeta[result.status]
  return (
    <tr className="border-t border-slate-100 align-top hover:bg-slate-50/70">
      <td className="px-4 py-3 text-sm font-semibold">{result.number}</td>
      <td className="px-4 py-3"><span className="inline-flex min-w-8 justify-center rounded-lg bg-slate-900 px-2 py-1 text-xs font-semibold text-white">{result.answer || '—'}</span></td>
      <td className="px-4 py-3"><span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-medium ${meta.className}`}>{meta.label}</span></td>
      <td className="px-4 py-3 text-xs text-slate-600">{(result.confidence * 100).toFixed(1)}%</td>
      <td className="px-4 py-3">
        <div className="flex max-w-[520px] flex-wrap gap-1.5">
          {result.options.map(option => (
            <span key={option.option} title={`填涂 ${option.fillRatio.toFixed(3)} · 暗色 ${option.darkRatio.toFixed(3)} · 对比 ${option.contrast.toFixed(1)}`} className={`rounded-md border px-1.5 py-1 font-mono text-[10px] ${option.option && result.answer.includes(option.option) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : option.status === 'ambiguous' ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-white text-slate-500'}`}>
              {option.option}:{option.score.toFixed(2)}
            </span>
          ))}
        </div>
        <p className="mt-2 text-[10px] leading-4 text-slate-400">{result.reason}</p>
      </td>
    </tr>
  )
}

export default function OmrLab() {
  const [file, setFile] = useState<File | null>(null)
  const [templateKey, setTemplateKey] = useState(TEMPLATE_OPTIONS[0].key)
  const [questionNumbers, setQuestionNumbers] = useState(DEFAULT_NUMBERS)
  const [questionType, setQuestionType] = useState<'single' | 'multiple'>('single')
  const [result, setResult] = useState<OmrTestResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const choose = (incoming: File | undefined) => {
    setError('')
    setResult(null)
    if (!incoming) return
    if (!ALLOWED_TYPES.includes(incoming.type)) { setError('请选择 JPG、PNG 或 WebP 答题卡图片'); return }
    if (incoming.size > MAX_FILE_SIZE) { setError('图片不能超过 15 MB'); return }
    setFile(incoming)
  }

  const submit = async () => {
    if (!file) { setError('请先上传答题卡图片'); return }
    setLoading(true)
    setError('')
    try {
      setResult(await api.testOmr(file, questionNumbers, questionType, templateKey))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '识别失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-7xl pb-20 lg:pb-0">
      <div className="mb-7">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">OMR 试验台</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">上传标准英语答题卡验证本地识别效果，不影响正式批改流程。</p>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[390px_minmax(0,1fr)]">
        <section className="rounded-2xl border border-slate-200/70 bg-white p-5">
          <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={event => { choose(event.target.files?.[0]); event.target.value = '' }} />
          {file ? <Preview file={file} onRemove={() => { setFile(null); setResult(null) }} /> : (
            <button type="button" onClick={() => inputRef.current?.click()} onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files?.[0]) }} className={`flex h-[300px] w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed transition ${dragging ? 'border-slate-500 bg-slate-100' : 'border-slate-200 bg-slate-50 hover:border-slate-400'}`}>
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-slate-700 shadow-sm"><ImagePlus size={28} /></div>
              <p className="mt-5 text-sm font-semibold text-slate-700">点击选择或拖拽答题卡图片</p>
              <p className="mt-2 text-xs text-slate-400">四角定位块需要完整入镜</p>
            </button>
          )}

          <div className="mt-5 grid gap-4">
            <label className="block"><span className="mb-2 block text-xs font-medium text-slate-600">答题卡模板</span><select value={templateKey} onChange={event => { setTemplateKey(event.target.value); setResult(null) }} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-100">{TEMPLATE_OPTIONS.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label>
            <label className="block"><span className="mb-2 block text-xs font-medium text-slate-600">题号范围</span><input value={questionNumbers} onChange={event => setQuestionNumbers(event.target.value)} placeholder={DEFAULT_NUMBERS} className="h-11 w-full rounded-xl border border-slate-200 px-3 font-mono text-sm outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-100" /></label>
            <label className="block"><span className="mb-2 block text-xs font-medium text-slate-600">题型</span><select value={questionType} onChange={event => setQuestionType(event.target.value as 'single' | 'multiple')} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-100"><option value="single">单选题</option><option value="multiple">多选题</option></select></label>
          </div>

          {error && <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-3 text-xs leading-5 text-rose-600"><AlertCircle size={16} className="mt-0.5 shrink-0" />{error}</div>}
          <button disabled={loading || !file} onClick={submit} className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40">
            {loading ? <><Loader2 size={18} className="animate-spin" />正在定位和识别填涂…</> : <>开始 OMR 识别<ArrowRight size={17} /></>}
          </button>
          <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-[10px] leading-5 text-slate-500"><FileImage size={14} className="mb-1" />{TEMPLATE_OPTIONS.find(option => option.key === templateKey)?.hint}空答、多涂、浅涂和定位异常会进入存疑，不会强行猜测。</div>
        </section>

        <section className="min-w-0">
          {!result ? (
            <div className="flex min-h-[520px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/60 p-8 text-center">
              <CheckCircle2 size={34} className="text-slate-300" />
              <h2 className="mt-4 text-sm font-semibold text-slate-600">等待识别结果</h2>
              <p className="mt-2 max-w-md text-xs leading-6 text-slate-400">识别后会显示透视校正调试图、每题答案、填涂分数、置信度和需要复核的题。</p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                <SummaryCard label="识别题数" value={result.summary.total} />
                <SummaryCard label="自动接受" value={result.summary.autoAccepted} tone="text-emerald-600" />
                <SummaryCard label="需要复核" value={result.summary.reviewRequired} tone={result.summary.reviewRequired ? 'text-amber-600' : 'text-slate-900'} />
                <SummaryCard label="空答 / 多涂" value={`${result.summary.blank} / ${result.summary.multiple}`} />
                <SummaryCard label="平均置信度" value={`${(result.summary.averageConfidence * 100).toFixed(1)}%`} />
              </div>

              {result.summary.reviewRequired > 0 && <div className="flex items-start gap-2 rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-700"><ShieldAlert size={16} className="mt-0.5 shrink-0" />存在空答、多涂、浅涂或低置信结果。正式接入前这些题应进入人工复核，而不是交给 VLM 猜整页答案。</div>}

              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">定位与填涂调试图</h2><span className="text-[10px] text-slate-400">模板 {result.template} · 定位置信度 {(result.alignment.confidence * 100).toFixed(1)}%</span></div>
                <img src={result.debugImage} alt="OMR 定位与识别调试图" className="max-h-[760px] w-full rounded-xl border border-slate-100 object-contain" />
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-left">
                    <thead className="bg-slate-50 text-[11px] text-slate-400"><tr><th className="px-4 py-3 font-medium">题号</th><th className="px-4 py-3 font-medium">答案</th><th className="px-4 py-3 font-medium">状态</th><th className="px-4 py-3 font-medium">置信度</th><th className="px-4 py-3 font-medium">选项填涂分数</th></tr></thead>
                    <tbody>{result.results.map(item => <ResultRow key={item.number} result={item} />)}</tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
