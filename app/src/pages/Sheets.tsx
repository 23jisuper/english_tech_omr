import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { CheckCircle2, Crosshair, FileImage, ScanSearch, Trash2, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import type { SheetTemplate } from '@/types'
import Button from '@/components/ui/ActionButton'
import { AuthImage } from '@/components/SubmissionPages'
import SheetCalibrator from '@/components/SheetCalibrator'

export default function Sheets() {
  const [sheets, setSheets] = useState<SheetTemplate[]>([])
  const [name, setName] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [calibrating, setCalibrating] = useState<SheetTemplate | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const reload = useCallback(async () => {
    try {
      setSheets(await api.sheets())
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载答题卡列表失败')
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  const pickFile = (event: ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0] ?? null)
    setError('')
    setNotice('')
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!file) {
      setError('请选择答题卡文件（PDF / PNG / JPG / WEBP）')
      return
    }
    setImporting(true)
    setError('')
    try {
      const created = await api.importSheet(name.trim(), file)
      await reload()
      setNotice(created.validation.ok
        ? `「${created.name}」导入成功：校验通过。批改前请先完成坐标标定。`
        : `「${created.name}」已导入，但校验未通过：${created.validation.issues.join('；')}`)
      setName('')
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入失败，请稍后重试')
    } finally {
      setImporting(false)
    }
  }

  const activate = async (sheet: SheetTemplate) => {
    try {
      await api.activateSheet(sheet.id)
      await reload()
      setNotice(`已将「${sheet.name}」设为当前答题卡`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败')
    }
  }

  const remove = async (sheet: SheetTemplate) => {
    if (!window.confirm(`确定删除「${sheet.name}」？该操作不可恢复。`)) return
    try {
      await api.deleteSheet(sheet.id)
      await reload()
      setNotice(`已删除「${sheet.name}」`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败')
    }
  }

  const readyCount = sheets.filter(sheet => sheet.calibrated).length

  return <div className="space-y-5">
    {calibrating && (
      <SheetCalibrator
        sheet={calibrating}
        onClose={() => setCalibrating(null)}
        onSaved={saved => {
          setCalibrating(null)
          reload()
          setNotice(`「${saved.name}」标定完成：批改时选择该模板，选择题将由本地 OMR 识别`)
        }}
      />
    )}
    <div className="flex items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">答题卡管理</h1>
        <p className="mt-1 text-xs text-slate-400">导入答题卡模板并完成坐标标定。选择题一律由本地 OMR 识别，未标定的模板无法用于批改。</p>
      </div>
      <span className="rounded-full bg-white px-3.5 py-1.5 text-[11px] text-slate-500 ring-1 ring-slate-900/[0.08]">
        共 {sheets.length} 个模板 · 可用于批改 {readyCount} 个
      </span>
    </div>

    <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-900/[0.04]">
      <form onSubmit={submit} className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <input value={name} onChange={event => setName(event.target.value)} placeholder="模板名称（留空则取文件名）" className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition focus:border-[#b2556e] focus:ring-4 focus:ring-[#b2556e]/10 lg:w-64" />
        <label className="flex h-11 flex-1 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 text-sm text-slate-500 transition hover:border-[#b2556e] hover:text-[#b2556e]">
          <FileImage size={16} />
          <span className="truncate">{file ? file.name : '选择答题卡文件（PDF / PNG / JPG / WEBP，≤30MB）'}</span>
          <input ref={inputRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={pickFile} className="hidden" />
        </label>
        <Button type="submit" loading={importing} className="h-11 lg:w-32">{importing ? '校验中…' : '导入并校验'}</Button>
      </form>
      {error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-600">{error}</p>}
      {notice && !error && <p className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-xs text-emerald-700">{notice}</p>}
    </section>

    <div className="grid gap-4 xl:grid-cols-2">
      {sheets.map(sheet => <SheetCard key={sheet.id} sheet={sheet} onActivate={activate} onDelete={remove} onCalibrate={() => setCalibrating(sheet)} />)}
    </div>
  </div>
}

function SheetCard({ sheet, onActivate, onDelete, onCalibrate }: { sheet: SheetTemplate; onActivate: (sheet: SheetTemplate) => void; onDelete: (sheet: SheetTemplate) => void; onCalibrate: () => void }) {
  const ok = sheet.validation.ok
  const pages = sheet.validation.pages ?? []
  return <section className={`overflow-hidden rounded-2xl bg-white ring-1 transition ${sheet.active ? 'ring-2 ring-[#b2556e]/40' : 'ring-slate-900/[0.04]'}`}>
    <div className="flex items-start gap-4 p-4">
      {sheet.previewUrls.length > 0
        ? <div className="flex h-28 w-20 shrink-0 overflow-hidden rounded-lg bg-slate-50 ring-1 ring-slate-900/[0.06]"><AuthImage src={sheet.previewUrls[0]} alt={`${sheet.name} 预览`} className="h-full w-full object-cover object-top" /></div>
        : <div className="flex h-28 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-300 ring-1 ring-slate-900/[0.06]"><FileImage size={28} /></div>}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="truncate text-sm font-semibold text-slate-900">{sheet.name}</h2>
          {sheet.active && <span className="rounded-full bg-[#b2556e]/10 px-2 py-0.5 text-[10px] font-medium text-[#b2556e]">当前使用</span>}
          {sheet.isBuiltin && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">内置</span>}
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${sheet.calibrated ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}`}>
            {sheet.calibrated ? 'OMR 就绪' : '未标定 · 不可批改'}
          </span>
        </div>
        <p className="mt-1 text-[10px] text-slate-400">
          {sheet.pageCount} 页 · 模板标识 {sheet.templateKey}
          {sheet.filename && ` · ${sheet.filename}`}
        </p>
        <div className="mt-2">
          {ok
            ? <p className="flex items-center gap-1.5 text-xs text-emerald-600"><CheckCircle2 size={14} />校验通过{pages[0]?.width ? ` · ${pages[0].width}×${pages[0].height} · 定位标 ${pages[0].anchors}/4` : ''}</p>
            : <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-xs text-amber-600"><XCircle size={14} />校验未通过</p>
              {(sheet.validation.issues ?? []).map((issue, index) => <p key={index} className="text-[11px] text-slate-500">· {issue}</p>)}
            </div>}
        </div>
        <div className="mt-3 flex items-center gap-2">
          {!sheet.isBuiltin && (
            <Button onClick={onCalibrate} variant="secondary" className="!h-8 !px-3 !text-[11px]">
              <Crosshair size={13} />{sheet.calibrated ? '重新标定坐标' : '标定坐标'}
            </Button>
          )}
          {!sheet.active && <Button onClick={() => onActivate(sheet)} variant="secondary" className="!h-8 !px-3 !text-[11px]"><ScanSearch size={13} />设为当前答题卡</Button>}
          {!sheet.isBuiltin && <button onClick={() => onDelete(sheet)} className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"><Trash2 size={13} />删除</button>}
        </div>
      </div>
    </div>
  </section>
}
