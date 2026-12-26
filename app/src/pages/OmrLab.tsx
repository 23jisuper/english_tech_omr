﻿﻿﻿﻿﻿﻿﻿import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CheckCircle2, FileImage, ImagePlus, Loader2, ShieldAlert, X } from 'lucide-react'
import { api } from '@/lib/api'
import ErrorNotice from '@/components/ui/ErrorNotice'
import type { OmrQuestionResult, OmrTestResult, SheetTemplate, View } from '@/types'

const MAX_FILE_SIZE = 15 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

const statusMeta: Record<OmrQuestionResult['status'], { label: string; className: string }> = {
  answered: { label: '已作答', className: 'bg-pine-wash text-pine border-pine/20' },
  blank: { label: '空答', className: 'bg-dai-wash text-dai border-dai/25' },
  multiple: { label: '多涂', className: 'bg-cinnabar-wash text-cinnabar border-cinnabar/25' },
  ambiguous: { label: '存疑', className: 'bg-rattan-wash text-rattan border-rattan/25' },
  missing: { label: '无坐标', className: 'bg-purple-50 text-purple-700 border-purple-100' },
}

function Preview({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [url] = useState(() => URL.createObjectURL(file))
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return (
    <div className="overflow-hidden rounded-md border border-line bg-paper-raised">
      <div className="relative bg-paper-sunken/60 p-3">
        <img src={url} alt="待识别答题卡" className="max-h-[420px] w-full rounded-md object-contain" />
        <button type="button" onClick={onRemove} aria-label="移除图片" className="absolute right-5 top-5 rounded-full bg-paper-raised/90 p-2 text-ink-2 shadow-sm hover:text-cinnabar"><X size={16} /></button>
      </div>
      <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs">
        <span className="truncate font-medium text-ink-2">{file.name}</span>
        <span className="ml-3 shrink-0 text-ink-3">{(file.size / 1024 / 1024).toFixed(2)} MB</span>
      </div>
    </div>
  )
}

function SummaryCard({ label, value, tone = 'text-ink' }: { label: string; value: string | number; tone?: string }) {
  return <div className="rounded-md border border-line bg-paper-raised p-4"><p className="text-[11px] text-ink-3">{label}</p><p className={`mt-2 text-2xl font-semibold ${tone}`}>{value}</p></div>
}

function ResultRow({ result }: { result: OmrQuestionResult }) {
  const meta = statusMeta[result.status]
  return (
    <tr className="border-t border-line align-top hover:bg-paper-sunken/30">
      <td className="px-4 py-3 text-sm font-semibold">{result.number}</td>
      <td className="px-4 py-3"><span className="inline-flex min-w-8 justify-center rounded-md bg-dai px-2 py-1 text-xs font-semibold text-paper-raised">{result.answer || '—'}</span></td>
      <td className="px-4 py-3"><span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-medium ${meta.className}`}>{meta.label}</span></td>
      <td className="px-4 py-3 text-xs text-ink-2">{(result.confidence * 100).toFixed(1)}%</td>
      <td className="px-4 py-3">
        <div className="flex max-w-[520px] flex-wrap gap-1.5">
          {result.options.map(option => (
            <span key={option.option} title={`填涂 ${option.fillRatio.toFixed(3)} · 暗色 ${option.darkRatio.toFixed(3)} · 对比 ${option.contrast.toFixed(1)}`} className={`rounded-md border px-1.5 py-1 font-mono text-[10px] ${option.option && result.answer.includes(option.option) ? 'border-pine/25 bg-pine-wash text-pine' : option.status === 'ambiguous' ? 'border-rattan/30 bg-rattan-wash text-rattan' : 'border-line bg-paper-raised text-ink-2'}`}>
              {option.option}:{option.score.toFixed(2)}
            </span>
          ))}
        </div>
        <p className="mt-2 text-[10px] leading-4 text-ink-3">{result.reason}</p>
      </td>
    </tr>
  )
}

export default function OmrLab({ onNavigate }: { onNavigate?: (view: View) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [templateKey, setTemplateKey] = useState('')
  const [sheets, setSheets] = useState<SheetTemplate[]>([])
  const [result, setResult] = useState<OmrTestResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    api.sheets()
      .then(items => {
        const ready = items.filter(item => item.calibrated)
        setSheets(ready)
        setTemplateKey(current => current || ready[0]?.id || '')
      })
      .catch(() => undefined)
  }, [])

  const templateOptions = sheets.map(item => ({
    key: item.id,
    label: item.name,
    hint: item.pageCount > 1
      ? `共 ${item.pageCount} 页 · 试验台按第 1 页标定坐标识别。`
      : '按标定坐标识别全部选择题。',
  }))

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
    if (!templateKey) { setError('请先在「答题卡管理」导入并标定答题卡模板'); return }
    setLoading(true)
    setError('')
    try {
      setResult(await api.testOmr(file, templateKey))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '识别失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-7xl pb-20 lg:pb-0">
      <div className="mb-5">
        <h1 className="font-serif text-[23px] font-semibold tracking-[0.08em] text-ink">OMR 试验台</h1>
        <p className="mt-1 text-[13px] text-ink-2">单张试读，完整还原本地识别的每一步；结果只用于验证，不影响正式批改数据。</p>
      </div>

      <div className="mb-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { step: '01', title: '四角定位', text: '按角标自动对齐，长条或方形角标都能识别' },
          { step: '02', title: '透视校正', text: '单应性变换还原，拍照倾斜、轻微旋转可纠正' },
          { step: '03', title: '模板映射', text: '标定坐标直接换算每题气泡位置，无需固定版式' },
          { step: '04', title: '填涂判读', text: '多阈值比对取最稳结果，空涂与多涂转存疑' },
        ].map(item => (
          <div key={item.step} className="rounded-md border border-line bg-paper-raised px-4 py-3">
            <span className="tnum font-mono text-[11px] text-ink-3">{item.step}</span>
            <p className="mt-1 text-[13px] font-medium text-ink">{item.title}</p>
            <p className="mt-1 text-xs leading-5 text-ink-2">{item.text}</p>
          </div>
        ))}
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[390px_minmax(0,1fr)]">
        <section className="rounded-md border border-line bg-paper-raised p-5">
          <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={event => { choose(event.target.files?.[0]); event.target.value = '' }} />
          {file ? <Preview file={file} onRemove={() => { setFile(null); setResult(null) }} /> : (
            <button type="button" onClick={() => inputRef.current?.click()} onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files?.[0]) }} className={`flex h-[300px] w-full flex-col items-center justify-center rounded-md border-2 border-dashed transition ${dragging ? 'border-dai/40 bg-paper-sunken/60' : 'border-line bg-paper-sunken/35 hover:border-line-strong'}`}>
              <div className="flex h-12 w-12 items-center justify-center rounded-md bg-paper-raised text-ink-2 ring-1 ring-line"><ImagePlus size={22} strokeWidth={1.6} /></div>
              <p className="mt-5 text-sm font-semibold text-ink">点击选择或拖拽答题卡图片</p>
              <p className="mt-2 text-xs text-ink-3">四角定位块需要完整入镜</p>
            </button>
          )}

          <div className="mt-5">
            <label className="block"><span className="mb-2 block text-xs font-medium text-ink-2">答题卡模板</span><select value={templateKey} onChange={event => { setTemplateKey(event.target.value); setResult(null) }} className="h-11 w-full rounded-md border border-line bg-paper-raised px-3 text-sm outline-none focus:border-line-strong focus:ring-4 focus:ring-dai/10">{templateOptions.length === 0 && <option value="">尚无可用模板，请先导入并标定</option>}{templateOptions.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label>
          </div>

          {error && <div className="mt-4"><ErrorNotice message={error} onNavigate={onNavigate} /></div>}
          <button disabled={loading || !file || !templateKey} onClick={submit} className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-md bg-dai text-[13px] font-medium text-paper-raised transition-colors hover:bg-dai-hover disabled:cursor-not-allowed disabled:opacity-40">
            {loading ? <><Loader2 size={18} className="animate-spin" />正在定位和识别填涂…</> : <>开始 OMR 识别<ArrowRight size={17} /></>}
          </button>
          <div className="mt-4 rounded-md bg-paper-sunken/35 px-4 py-3 text-[10px] leading-5 text-ink-2"><FileImage size={14} className="mb-1" />{templateOptions.find(option => option.key === templateKey)?.hint || '请先在「答题卡管理」导入并标定答题卡模板。'}空答、多涂、浅涂和定位异常会进入存疑，不会强行猜测。</div>
        </section>

        <section className="min-w-0">
          {!result ? (
            <div className="flex min-h-[520px] flex-col items-center justify-center rounded-md border border-dashed border-line bg-paper-raised/60 p-8 text-center">
              <CheckCircle2 size={34} className="text-ink-3" />
              <h2 className="mt-4 text-sm font-semibold text-ink-2">等待识别结果</h2>
              <p className="mt-2 max-w-md text-xs leading-6 text-ink-3">识别后会显示透视校正调试图、每题答案、填涂分数、置信度和需要复核的题。</p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                <SummaryCard label="识别题数" value={result.summary.total} />
                <SummaryCard label="自动接受" value={result.summary.autoAccepted} tone="text-pine" />
                <SummaryCard label="需要复核" value={result.summary.reviewRequired} tone={result.summary.reviewRequired ? 'text-rattan' : 'text-ink'} />
                <SummaryCard label="空答 / 多涂" value={`${result.summary.blank} / ${result.summary.multiple}`} />
                <SummaryCard label="平均置信度" value={`${(result.summary.averageConfidence * 100).toFixed(1)}%`} />
              </div>

              {result.summary.reviewRequired > 0 && <div className="flex items-start gap-2 rounded-md border border-rattan/25 bg-rattan-wash px-4 py-3 text-xs leading-5 text-rattan"><ShieldAlert size={16} className="mt-0.5 shrink-0" />存在空答、多涂、浅涂或低置信结果。正式接入前这些题应进入人工复核，而不是交给 VLM 猜整页答案。</div>}

              <div className="rounded-md border border-line bg-paper-raised p-4">
                <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">定位与填涂调试图</h2><span className="text-[10px] text-ink-3">模板 {result.template} · 定位置信度 {(result.alignment.confidence * 100).toFixed(1)}%</span></div>
                <img src={result.debugImage} alt="OMR 定位与识别调试图" className="max-h-[760px] w-full rounded-md border border-line object-contain" />
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line/80 pt-3 text-[11px] text-ink-2">
                  <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full border-2 border-[#2563eb]" />定位标（四角）</span>
                  <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm border-2 border-[#16a34a]" />已作答</span>
                  <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm border-2 border-[#2563eb]" />空答</span>
                  <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm border-2 border-[#dc2626]" />多涂</span>
                  <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm border-2 border-[#d97706]" />存疑 / 浅涂</span>
                  <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm border-2 border-[#9333ea]" />无坐标</span>
                  <span className="ml-auto text-ink-3">框线加粗为最终判定项，浅灰为同题未选选项</span>
                </div>
              </div>

              <div className="overflow-hidden rounded-md border border-line bg-paper-raised">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-left">
                    <thead className="bg-paper-sunken/35 text-[11px] text-ink-3"><tr><th className="px-4 py-3 font-medium">题号</th><th className="px-4 py-3 font-medium">答案</th><th className="px-4 py-3 font-medium">状态</th><th className="px-4 py-3 font-medium">置信度</th><th className="px-4 py-3 font-medium">选项填涂分数</th></tr></thead>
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
