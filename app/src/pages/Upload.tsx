import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Check, CheckCircle2, ChevronLeft, ChevronRight, ImageOff, ImagePlus, Loader2, Plus, RotateCcw, User, X } from 'lucide-react'
import { api } from '@/lib/api'
import Mascot from '@/components/ui/Mascot'
import type { ExamSummary, Health, SheetTemplate, Submission } from '@/types'

const MAX_PAGES = 6
const MAX_PAGE_SIZE = 15 * 1024 * 1024
const MAX_TOTAL_SIZE = 40 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

interface StudentDraft {
  key: string
  name: string
  files: File[]
  error?: string
}

type BatchStatus = 'pending' | 'grading' | 'done' | 'failed'
interface BatchRow extends StudentDraft { status: BatchStatus; score?: number; totalScore?: number }

let draftSeq = 0

/** 拖拽条目递归遍历。 */
interface PickedFile { path: string; file: File }

function traverseEntry(entry: FileSystemEntry, prefix: string, out: PickedFile[]): Promise<void> {
  if (entry.isFile) {
    return new Promise(resolve => (entry as FileSystemFileEntry).file(file => {
      out.push({ path: prefix ? `${prefix}/${entry.name}` : entry.name, file })
      resolve()
    }, () => resolve()))
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    return new Promise(resolve => {
      const all: FileSystemEntry[] = []
      const readBatch = () => reader.readEntries(entries => {
        if (!entries.length) {
          const next = prefix ? `${prefix}/${entry.name}` : entry.name
          Promise.all(all.map(item => traverseEntry(item, next, out))).then(() => resolve())
        } else { all.push(...entries); readBatch() }
      }, () => resolve())
      readBatch()
    })
  }
  return Promise.resolve()
}

/** 按“图片直接所在的文件夹”分组：该文件夹名即学生姓名。
 *  因此无论选中单个学生文件夹，还是包含多个学生子文件夹的父文件夹，分组都正确。 */
function groupByFolder(picked: PickedFile[]): StudentDraft[] {
  const groups = new Map<string, File[]>()
  const loose: File[] = []
  for (const { path, file } of picked) {
    const segments = path.split('/')
    if (segments.length > 1) {
      const name = segments[segments.length - 2].trim() || '未命名学生'
      groups.set(name, [...(groups.get(name) || []), file])
    } else loose.push(file)
  }
  const drafts: StudentDraft[] = []
  for (const [name, files] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], 'zh-CN'))) {
    drafts.push({ key: `student-${Date.now()}-${draftSeq++}`, name, files: files.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true })) })
  }
  if (loose.length) drafts.push({ key: `student-${Date.now()}-${draftSeq++}`, name: '', files: loose.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true })) })
  return drafts
}

/** 单页预览缩略图。 */
function PageThumb({ file, index, total, onMove, onRemove }: { file: File; index: number; total: number; onMove: (direction: -1 | 1) => void; onRemove: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file])
  const [broken, setBroken] = useState(false)
  return (
    <article className="group overflow-hidden rounded-xl bg-white ring-1 ring-slate-900/[0.06] transition hover:ring-slate-900/[0.14]">
      <div className="relative aspect-[3/4] bg-slate-50">
        {url && !broken
          ? <img src={url} alt={`答题卡第 ${index + 1} 页`} onLoad={() => setBroken(false)} onError={() => setBroken(true)} className="h-full w-full object-contain" />
          : <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-slate-300"><ImageOff size={22} /><span className="text-[9px]">预览加载失败</span></div>}
        <span className="absolute left-2 top-2 rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[9px] font-medium text-white">第 {index + 1} 页</span>
        <div className="absolute inset-x-2 bottom-2 flex justify-end gap-1 opacity-0 transition group-hover:opacity-100">
          <button type="button" disabled={index === 0} onClick={() => onMove(-1)} aria-label="前移" className="rounded-md bg-white/90 p-1 text-slate-500 shadow hover:text-slate-800 disabled:opacity-30"><ChevronLeft size={13} /></button>
          <button type="button" disabled={index === total - 1} onClick={() => onMove(1)} aria-label="后移" className="rounded-md bg-white/90 p-1 text-slate-500 shadow hover:text-slate-800 disabled:opacity-30"><ChevronRight size={13} /></button>
          <button type="button" onClick={onRemove} aria-label="移除" className="rounded-md bg-white/90 p-1 text-slate-500 shadow hover:text-rose-500"><X size={13} /></button>
        </div>
      </div>
      <div className="truncate px-2.5 py-1.5 text-[10px] text-slate-500" title={file.name}>{file.name}<span className="ml-1 text-slate-300">{(file.size / 1024 / 1024).toFixed(1)}M</span></div>
    </article>
  )
}

function validateFiles(label: string, files: File[]): string {
  const invalid = files.find(file => !ALLOWED_TYPES.includes(file.type))
  if (invalid) return `${invalid.name} 格式不支持，仅支持 JPG、PNG 或 WebP 图片`
  const oversized = files.find(file => file.size > MAX_PAGE_SIZE)
  if (oversized) return `${label}：${oversized.name} 超过 15 MB`
  if (files.length > MAX_PAGES) return `${label}：答题卡超过 ${MAX_PAGES} 页（当前 ${files.length} 页）`
  const total = files.reduce((sum, file) => sum + file.size, 0)
  if (total > MAX_TOTAL_SIZE) return `${label}：答题卡总大小超过 40 MB`
  return ''
}

function ExamPicker({ exams, value, onChange }: { exams: ExamSummary[]; value: string; onChange: (id: string) => void }) {
  return <label className="block max-w-md"><span className="mb-2 block text-xs font-medium text-slate-600">选择试卷</span><select value={value} onChange={event => onChange(event.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#b2556e] focus:ring-4 focus:ring-[#b2556e]/10">{exams.map(exam => <option key={exam.id} value={exam.id}>{exam.name}（{exam.totalScore} 分）</option>)}</select></label>
}

export default function Upload({ exams, health, onUploaded }: { exams: ExamSummary[]; health: Health | null; onUploaded: (submissions: Submission[]) => void }) {
  const [mode, setMode] = useState<'single' | 'batch'>('single')
  const [examId, setExamId] = useState(exams[0]?.id || '')
  const [sheets, setSheets] = useState<SheetTemplate[]>([])
  const [sheetId, setSheetId] = useState('')
  // 单个上传
  const [studentName, setStudentName] = useState('')
  const [singleFiles, setSingleFiles] = useState<File[]>([])
  // 批量上传
  const [students, setStudents] = useState<StudentDraft[]>([])
  const [rows, setRows] = useState<BatchRow[] | null>(null)
  const [dragging, setDragging] = useState(false)
  const [importing, setImporting] = useState(false)
  const [singleLoading, setSingleLoading] = useState(false)
  const [error, setError] = useState('')
  const folderInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const singleInputRef = useRef<HTMLInputElement>(null)
  const modelUnavailable = health?.aiConfigured === false
  const effectiveExamId = examId || exams[0]?.id || ''
  const activeSheet = sheets.find(sheet => sheet.id === sheetId)

  useEffect(() => {
    api.sheets().then(list => {
      setSheets(list)
      setSheetId(current => current || (list.find(sheet => sheet.active && sheet.calibrated)?.id ?? list.find(sheet => sheet.calibrated)?.id ?? ''))
    }).catch(() => setSheets([]))
  }, [])
  // 选择题一律由本地 OMR 识别：内置模板自带坐标；自定义模板必须先完成可视化标定。
  const selectedSheetReady = !!activeSheet && activeSheet.calibrated

  const patch = (key: string, data: Partial<StudentDraft>) => setStudents(list => list.map(s => s.key === key ? { ...s, ...data, error: undefined } : s))

  const importFiles = (incoming: File[]) => {
    setError('')
    if (!incoming.length) return
    const picked: PickedFile[] = incoming.map(file => ({ path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name, file }))
    const drafts = groupByFolder(picked)
    for (const draft of drafts) {
      const problem = validateFiles(draft.name || '未命名学生', draft.files)
      if (problem) { setError(problem); return }
    }
    setStudents(current => {
      const merged = [...current]
      for (const draft of drafts) {
        const existing = draft.name && merged.find(s => s.name === draft.name)
        if (existing) {
          const fresh = draft.files.filter(file => !existing.files.some(item => item.name === file.name && item.size === file.size))
          existing.files = [...existing.files, ...fresh].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }))
        } else merged.push(draft)
      }
      return merged.map(s => ({ ...s }))
    })
  }

  const onDrop = async (event: React.DragEvent) => {
    event.preventDefault(); setDragging(false)
    const items = Array.from(event.dataTransfer.items)
    const entries = items.map(item => item.webkitGetAsEntry?.()).filter((entry): entry is FileSystemEntry => !!entry)
    if (!entries.length) { importFiles(Array.from(event.dataTransfer.files)); return }
    setImporting(true)
    const picked: PickedFile[] = []
    await Promise.all(entries.map(entry => traverseEntry(entry, '', picked)))
    setImporting(false)
    importFiles(picked.map(p => p.file))
  }

  const move = (key: string, index: number, direction: -1 | 1) => setStudents(list => list.map(s => {
    if (s.key !== key) return s
    const next = [...s.files]
    const [file] = next.splice(index, 1)
    next.splice(index + direction, 0, file)
    return { ...s, files: next }
  }))

  const submitSingle = async () => {
    if (!effectiveExamId) { setError('请选择试卷'); return }
    if (!studentName.trim()) { setError('请填写学生姓名'); return }
    if (!selectedSheetReady) { setError('所选答题卡模板尚未标定坐标，无法批改。请先在「答题卡管理」中完成标定'); return }
    const problem = validateFiles(studentName.trim(), singleFiles)
    if (problem) { setError(singleFiles.length ? problem : '请上传至少一页答题卡'); return }
    if (modelUnavailable) { setError('模型尚未配置，请先在“模型与设置”完成配置'); return }
    setError(''); setSingleLoading(true)
    try { onUploaded([await api.upload(effectiveExamId, studentName.trim(), singleFiles, sheetId)]) } catch (reason) { setError(reason instanceof Error ? reason.message : '批改失败') } finally { setSingleLoading(false) }
  }

  const runBatch = async (drafts: StudentDraft[]) => {
    if (modelUnavailable) { setError('模型尚未配置，请先在“模型与设置”完成配置'); return }
    setError('')
    setRows(drafts.map(d => ({ ...d, status: 'pending' as BatchStatus })))
    const succeeded: Submission[] = []
    for (const [index, draft] of drafts.entries()) {
      setRows(list => list?.map((row, i) => i === index ? { ...row, status: 'grading' as BatchStatus } : row) || null)
      try {
        const result = await api.upload(effectiveExamId, draft.name.trim(), draft.files, sheetId)
        succeeded.push(result)
        setRows(list => list?.map((row, i) => i === index ? { ...row, status: 'done' as BatchStatus, score: result.score, totalScore: result.totalScore } : row) || null)
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : '批改失败'
        setRows(list => list?.map((row, i) => i === index ? { ...row, status: 'failed' as BatchStatus, error: message } : row) || null)
      }
    }
    return succeeded
  }

  const submitBatch = async () => {
    if (!effectiveExamId) { setError('请选择试卷'); return }
    if (!selectedSheetReady) { setError('所选答题卡模板尚未标定坐标，无法批改。请先在「答题卡管理」中完成标定'); return }
    if (!students.length) { setError('请先选择或拖拽学生答题卡文件夹'); return }
    const unnamed = students.find(s => !s.name.trim())
    if (unnamed) { setError('请为每位学生填写姓名（文件夹名将自动作为姓名）'); return }
    const empty = students.find(s => !s.files.length)
    if (empty) { setError(`请为 ${empty.name} 上传至少一页答题卡`); return }
    await runBatch(students)
  }

  const doneCount = rows?.filter(r => r.status === 'done').length || 0
  const failedRows = rows?.filter(r => r.status === 'failed') || []
  const finished = !!rows && rows.every(r => r.status === 'done' || r.status === 'failed')

  return (
    <div className="mx-auto max-w-4xl pb-20 lg:pb-0">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">上传答题卡</h1>

      <div className="mt-5 inline-flex rounded-full bg-slate-100 p-1">
        {([['single', '单个上传'], ['batch', '批量上传']] as const).map(([value, label]) => <button key={value} onClick={() => { setMode(value); setError('') }} className={`h-9 rounded-full px-5 text-xs font-semibold transition ${mode === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{label}</button>)}
      </div>

      <section className="mt-5 rounded-2xl bg-white p-5 ring-1 ring-slate-900/[0.04] md:p-7">
        <div className="grid gap-4 sm:grid-cols-2">
          <ExamPicker exams={exams} value={effectiveExamId} onChange={setExamId} />
          <div className="max-w-md">
            <span className="mb-2 block text-xs font-medium text-slate-600">答题卡模板</span>
            <select value={sheetId} onChange={event => setSheetId(event.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#b2556e] focus:ring-4 focus:ring-[#b2556e]/10">
              {sheets.map(sheet => <option key={sheet.id} value={sheet.id}>{sheet.name}（{sheet.calibrated ? 'OMR' : '未标定'}）</option>)}
            </select>
            <p className={`mt-1.5 text-[11px] ${selectedSheetReady ? 'text-slate-400' : 'text-amber-600'}`}>
              {selectedSheetReady
                ? '选择题由本地 OMR 秒级识别（多涂、空白自动转人工复核），填空与作文交给 AI。'
                : '该模板尚未标定坐标，无法用于批改。请前往「答题卡管理」完成标定后再选择。'}
            </p>
          </div>
        </div>

        {mode === 'single' ? <>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <label className="block"><span className="mb-2 block text-xs font-medium text-slate-600">学生姓名</span><div className="relative"><User size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" /><input value={studentName} onChange={event => setStudentName(event.target.value)} placeholder="请输入学生姓名" className="h-11 w-full rounded-xl border border-slate-200 pl-8 pr-3 text-sm outline-none placeholder:text-slate-300 focus:border-[#b2556e] focus:ring-4 focus:ring-[#b2556e]/10" /></div></label>
            <div className="flex items-end"><input ref={singleInputRef} type="file" multiple accept="image/png,image/jpeg,image/webp" className="hidden" onChange={event => { const incoming = Array.from(event.target.files || []); const problem = validateFiles(studentName || '该学生', incoming); if (problem) { setError(problem) } else setSingleFiles(current => { const merged = [...current, ...incoming.filter(f => !current.some(item => item.name === f.name && item.size === f.size))]; return merged.length > MAX_PAGES ? (setError(`每位学生最多 ${MAX_PAGES} 页`), current) : merged }); event.target.value = '' }} /><button type="button" onClick={() => singleInputRef.current?.click()} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 text-xs font-medium text-slate-500 hover:bg-slate-50"><ImagePlus size={15} />选择答题卡图片（1–{MAX_PAGES} 页）</button></div>
          </div>
          {!!singleFiles.length && <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">{singleFiles.map((file, index) => <PageThumb key={`${file.name}-${file.size}-${file.lastModified}`} file={file} index={index} total={singleFiles.length} onMove={direction => setSingleFiles(current => { const next = [...current]; const [f] = next.splice(index, 1); next.splice(index + direction, 0, f); return next })} onRemove={() => setSingleFiles(current => current.filter((_, i) => i !== index))} />)}</div>}
        </> : <>
          <input ref={folderInputRef} type="file" multiple className="hidden" accept="image/png,image/jpeg,image/webp" {...{ webkitdirectory: '' }} onChange={event => { importFiles(Array.from(event.target.files || [])); event.target.value = '' }} />
          <input ref={fileInputRef} type="file" multiple accept="image/png,image/jpeg,image/webp" className="hidden" onChange={event => { importFiles(Array.from(event.target.files || [])); event.target.value = '' }} />
          <button type="button" disabled={importing} onClick={() => folderInputRef.current?.click()} onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={onDrop} className={`mt-6 flex h-40 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed transition disabled:opacity-60 ${dragging ? 'border-[#b2556e] bg-[#b2556e]/5' : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'}`}>
            {importing ? <><Loader2 size={24} className="animate-spin text-[#b2556e]" /><p className="mt-3 text-sm font-medium text-slate-600">正在读取文件夹…</p></> : <><span className="flex flex-col items-center gap-2 sm:flex-row sm:gap-4"><Mascot pose="work" className="h-20 sm:h-24" /><span className="text-center sm:text-left"><p className="text-sm font-medium text-slate-700">点击选择文件夹，或把学生文件夹（可多个）拖到这里</p><p className="mt-1.5 text-xs text-slate-400">直接包含答题卡图片的文件夹名 = 学生姓名 · 每位 1–{MAX_PAGES} 张</p></span></span></>}
          </button>
          {!rows && !!students.length && <><div className="mb-3 mt-6 flex items-center justify-between"><span className="text-xs font-medium text-slate-600">已识别 {students.length} 位学生</span><span className="text-[10px] text-slate-400">可修改姓名、调整页序</span></div>
            <div className="space-y-4">
              {students.map((student, studentIndex) => (
                <div key={student.key} className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">{studentIndex + 1}</span>
                    <div className="relative flex-1"><User size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" /><input value={student.name} onChange={event => patch(student.key, { name: event.target.value })} placeholder="学生姓名（默认取文件夹名）" className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-sm outline-none placeholder:text-slate-300 focus:border-[#b2556e]" /></div>
                    {students.length > 1 && <button type="button" onClick={() => setStudents(list => list.filter(s => s.key !== student.key))} aria-label="移除该学生" className="rounded-lg p-2 text-slate-300 hover:bg-rose-50 hover:text-rose-500"><X size={16} /></button>}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                    {student.files.map((file, index) => <PageThumb key={`${file.name}-${file.size}-${file.lastModified}`} file={file} index={index} total={student.files.length} onMove={direction => move(student.key, index, direction)} onRemove={() => patch(student.key, { files: student.files.filter((_, i) => i !== index) })} />)}
                    {student.files.length < MAX_PAGES && <button type="button" onClick={() => fileInputRef.current?.click()} className="flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 text-slate-400 hover:border-[#b2556e] hover:text-[#b2556e]"><Plus size={16} /><span className="text-[9px]">加一页</span></button>}
                  </div>
                </div>
              ))}
            </div></>}
          {rows && <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200/80">
            <div className="flex items-center justify-between border-b bg-slate-50/60 px-5 py-3.5"><h3 className="text-xs font-semibold">批量识别进度</h3>{!finished && <span className="flex items-center gap-1.5 text-[10px] text-slate-400"><Loader2 size={11} className="animate-spin" />识别中 {rows.filter(r => r.status === 'grading' || r.status === 'pending').length} 位</span>}</div>
            <div className="divide-y divide-slate-100">{rows.map((row, index) => (
              <div key={row.key} className="flex items-center gap-3 px-5 py-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600">{index + 1}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium text-slate-700">{row.name}</span><span className="mt-0.5 block truncate text-[10px] text-slate-300">{row.files.length} 页</span></span>
                {row.status === 'pending' && <span className="text-[10px] text-slate-400">等待中</span>}
                {row.status === 'grading' && <span className="flex items-center gap-1.5 text-[10px] text-[#b2556e]"><Loader2 size={12} className="animate-spin" />识别中…</span>}
                {row.status === 'done' && <span className="flex items-center gap-1.5 text-[10px] font-medium text-emerald-600"><CheckCircle2 size={13} />识别完成{row.score !== undefined && <b> · {row.score}/{row.totalScore}</b>}</span>}
                {row.status === 'failed' && <span className="flex items-center gap-1.5 text-[10px] text-rose-500"><AlertCircle size={13} />{row.error || '识别失败'}</span>}
              </div>
            ))}</div>
            {finished && <div className="flex flex-col items-center gap-3 border-t bg-slate-50/60 px-5 py-5">
              <p className="text-xs text-slate-600">完成：成功 {doneCount} 位{failedRows.length ? `，失败 ${failedRows.length} 位` : ''}</p>
              <div className="flex items-center gap-3">
                {doneCount > 0 && <button onClick={() => onUploaded([])} className="flex h-10 items-center gap-1.5 rounded-full bg-[#b2556e] px-5 text-xs font-semibold text-white hover:bg-[#c2657f]"><Check size={14} />去复核</button>}
                {failedRows.length > 0 && <button onClick={() => runBatch(failedRows)} className="flex h-10 items-center gap-1.5 rounded-full bg-slate-900/[0.06] px-5 text-xs font-semibold text-slate-700 hover:bg-slate-900/[0.1]"><RotateCcw size={13} />重试失败</button>}
              </div>
            </div>}
          </div>}
        </>}

        {modelUnavailable && <div className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-700">模型尚未配置，请先在“模型与设置”完成配置和连接测试。</div>}
        {error && <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-3 text-xs leading-5 text-rose-600"><AlertCircle size={16} className="mt-0.5 shrink-0" />{error}</div>}
        {mode === 'single'
          ? <button disabled={singleLoading || !exams.length || modelUnavailable} onClick={submitSingle} className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#b2556e] text-sm font-medium text-white transition hover:bg-[#c2657f] disabled:cursor-not-allowed disabled:opacity-40">{singleLoading ? <><Loader2 size={17} className="animate-spin" />正在批改…</> : '开始批改'}</button>
          : !rows && <button disabled={!exams.length || modelUnavailable || !students.length} onClick={submitBatch} className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#b2556e] text-sm font-medium text-white transition hover:bg-[#c2657f] disabled:cursor-not-allowed disabled:opacity-40"><CheckCircle2 size={16} />批量批改{students.length > 1 ? `（${students.length} 位学生）` : ''}</button>}
      </section>
    </div>
  )
}
