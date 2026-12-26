﻿﻿﻿﻿﻿﻿﻿import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { CheckCircle2, Crosshair, Download, FileImage, FileJson, ScanSearch, Trash2, Upload, XCircle } from 'lucide-react'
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
  const jsonInputRef = useRef<HTMLInputElement>(null)
  const [jsonFile, setJsonFile] = useState<File | null>(null)
  const [importingJson, setImportingJson] = useState(false)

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

  const pickJson = (event: ChangeEvent<HTMLInputElement>) => {
    setJsonFile(event.target.files?.[0] ?? null)
    setError('')
    setNotice('')
  }

  const submitJson = async (event: FormEvent) => {
    event.preventDefault()
    if (!jsonFile) {
      setError('请选择模板 JSON 文件')
      return
    }
    setImportingJson(true)
    setError('')
    try {
      const created = await api.importSheetJson(name.trim(), jsonFile)
      await reload()
      setNotice(`已导入模板「${created.name}」，坐标已就绪，可直接用于批改。`)
      setName('')
      setJsonFile(null)
      if (jsonInputRef.current) jsonInputRef.current.value = ''
    } catch (err) {
      setError(err instanceof Error ? err.message : '模板 JSON 导入失败')
    } finally {
      setImportingJson(false)
    }
  }

  const exportSheet = async (sheet: SheetTemplate) => {
    try {
      const blob = await api.exportSheet(sheet.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${sheet.name.replace(/[\\/:*?"<>|]+/g, '_') || '答题卡模板'}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      setNotice(`已导出「${sheet.name}」模板 JSON，可在其他电脑导入。`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出失败')
    }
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

  return <div className="space-y-5 pb-20 lg:pb-0">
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
        <h1 className="font-serif text-[23px] font-semibold tracking-[0.08em] text-ink">答题卡管理</h1>
        <p className="mt-1 text-[13px] text-ink-2">导入答题卡并完成坐标标定。模板以 JSON 文件保存，支持导出/导入迁移；选择题一律由本地 OMR 识别。</p>
      </div>
      <span className="rounded-md border border-line bg-paper-raised px-3 py-1.5 text-xs text-ink-2">
        共 {sheets.length} 个模板 · 可用于批改 {readyCount} 个
      </span>
    </div>

    <section data-tour="sheet-import" className="rounded-md bg-paper-raised p-4 ring-1 ring-ink/[0.04]">
      <form onSubmit={submit} className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <input value={name} onChange={event => setName(event.target.value)} placeholder="模板名称（留空则取文件名）" className="h-11 rounded-md border border-line bg-paper-raised px-4 text-sm outline-none transition focus:border-dai focus:ring-4 focus:ring-dai/10 lg:w-64" />
        <label className="flex h-11 flex-1 cursor-pointer items-center gap-2 rounded-md border border-dashed border-line-strong px-4 text-sm text-ink-2 transition hover:border-dai hover:text-cinnabar">
          <FileImage size={16} />
          <span className="truncate">{file ? file.name : '选择答题卡文件（PDF / PNG / JPG / WEBP，≤30MB）'}</span>
          <input ref={inputRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={pickFile} className="hidden" />
        </label>
        <Button type="submit" loading={importing} className="h-11 lg:w-32">{importing ? '校验中…' : '导入并校验'}</Button>
      </form>
      <form onSubmit={submitJson} className="mt-3 flex flex-col gap-3 border-t border-line pt-3 lg:flex-row lg:items-center">
        <label className="flex h-11 flex-1 cursor-pointer items-center gap-2 rounded-md border border-dashed border-line-strong px-4 text-sm text-ink-2 transition hover:border-dai hover:text-cinnabar">
          <FileJson size={16} />
          <span className="truncate">{jsonFile ? jsonFile.name : '导入模板 JSON（.json，坐标完整保留，可直接批改）'}</span>
          <input ref={jsonInputRef} type="file" accept=".json,application/json" onChange={pickJson} className="hidden" />
        </label>
        <Button type="submit" variant="secondary" loading={importingJson} className="h-11 lg:w-32">
          <Upload size={15} />导入 JSON
        </Button>
      </form>
      {error && <p role="alert" className="mt-3 rounded-md bg-cinnabar-wash px-4 py-3 text-xs text-cinnabar">{error}</p>}
      {notice && !error && <p className="mt-3 rounded-md bg-pine-wash px-4 py-3 text-xs text-pine">{notice}</p>}
    </section>

    <div data-tour="sheet-list" className="grid gap-4 xl:grid-cols-2">
      {sheets.map(sheet => <SheetCard key={sheet.id} sheet={sheet} onActivate={activate} onDelete={remove} onCalibrate={() => setCalibrating(sheet)} onExport={exportSheet} />)}
    </div>
  </div>
}

function SheetCard({ sheet, onActivate, onDelete, onCalibrate, onExport }: { sheet: SheetTemplate; onActivate: (sheet: SheetTemplate) => void; onDelete: (sheet: SheetTemplate) => void; onCalibrate: () => void; onExport: (sheet: SheetTemplate) => void }) {
  const ok = sheet.validation.ok
  const pages = sheet.validation.pages ?? []
  return <section className={`panel overflow-hidden transition ${sheet.active ? 'ring-2 ring-dai/20 border-dai/40' : ''}`}>
    <div className="flex items-start gap-4 p-4">
      {sheet.previewUrls.length > 0
        ? <div className="flex h-28 w-20 shrink-0 overflow-hidden rounded-md bg-paper-sunken/35 ring-1 ring-ink/[0.06]"><AuthImage src={sheet.previewUrls[0]} alt={`${sheet.name} 预览`} className="h-full w-full object-cover object-top" /></div>
        : <div className="flex h-28 w-20 shrink-0 items-center justify-center rounded-md bg-paper-sunken/35 text-ink-3 ring-1 ring-ink/[0.06]"><FileImage size={28} /></div>}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="truncate text-sm font-semibold text-ink">{sheet.name}</h2>
          {sheet.active && <span className="rounded bg-dai-wash px-1.5 py-0.5 text-[10px] font-medium text-dai">当前使用</span>}
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${sheet.calibrated ? 'bg-pine-wash text-pine' : 'bg-rattan-wash text-rattan'}`}>
            {sheet.calibrated ? 'OMR 就绪' : '未标定 · 不可批改'}
          </span>
        </div>
        <p className="mt-1 text-[10px] text-ink-3">
          {sheet.pageCount} 页 · 模板标识 {sheet.templateKey}
          {sheet.filename && ` · ${sheet.filename}`}
        </p>
        <div className="mt-2">
          {ok
            ? <p className="flex items-center gap-1.5 text-xs text-pine"><CheckCircle2 size={14} />校验通过{pages[0]?.width ? ` · ${pages[0].width}×${pages[0].height} · 定位标 ${pages[0].anchors}/4` : ''}</p>
            : <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-xs text-rattan"><XCircle size={14} />校验未通过</p>
              {(sheet.validation.issues ?? []).map((issue, index) => <p key={index} className="text-[11px] text-ink-2">· {issue}</p>)}
            </div>}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {sheet.previewUrls.length > 0 && (
            <Button onClick={onCalibrate} variant="secondary" className="!h-8 !px-3 !text-[11px]">
              <Crosshair size={13} />{sheet.calibrated ? '重新标定坐标' : '标定坐标'}
            </Button>
          )}
          {sheet.calibrated && (
            <Button onClick={() => onExport(sheet)} variant="secondary" className="!h-8 !px-3 !text-[11px]">
              <Download size={13} />导出 JSON
            </Button>
          )}
          {!sheet.active && <Button onClick={() => onActivate(sheet)} variant="secondary" className="!h-8 !px-3 !text-[11px]"><ScanSearch size={13} />设为当前答题卡</Button>}
          <button onClick={() => onDelete(sheet)} className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-ink-2 transition-colors hover:bg-cinnabar-wash hover:text-cinnabar"><Trash2 size={13} />删除</button>
        </div>
      </div>
    </div>
  </section>
}
