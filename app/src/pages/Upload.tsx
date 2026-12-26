﻿﻿﻿﻿﻿﻿﻿import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Check, CheckCircle2, ChevronLeft, ChevronRight, Download, FolderUp, ImageOff, ImagePlus, Loader2, Plus, RotateCcw, X } from 'lucide-react'
import { api } from '@/lib/api'
import ErrorNotice from '@/components/ui/ErrorNotice'
import { explainError } from '@/lib/errorGuide'
import PageHeader from '@/components/ui/PageHeader'
import type { ExamSummary, SheetTemplate, Submission, View } from '@/types'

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
interface BatchRow extends StudentDraft { status: BatchStatus; score?: number; totalScore?: number; progress?: number }

async function waitForGrading(id: string, onProgress?: (progress: number) => void): Promise<Submission> {
  for (let attempt = 0; attempt < 450; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 2000))
    let status
    try { status = await api.submissionStatus(id) } catch { continue }
    onProgress?.(status.progress)
    if (status.status === 'failed') throw new Error(status.errorMessage || '批改失败，请重试')
    if (status.status === 'reviewing' || status.status === 'completed') return api.submission(id)
  }
  throw new Error('批改耗时较长，请稍后到「成绩中心」查看结果')
}

let draftSeq = 0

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

function PageThumb({ file, index, total, onMove, onRemove }: { file: File; index: number; total: number; onMove: (direction: -1 | 1) => void; onRemove: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file])
  const [broken, setBroken] = useState(false)
  return (
    <article className="group overflow-hidden rounded-md border border-line bg-paper-raised transition-colors hover:border-line-strong">
      <div className="relative aspect-[3/4] bg-paper-sunken/35">
        {url && !broken
          ? <img src={url} alt={`答题卡第 ${index + 1} 页`} onLoad={() => setBroken(false)} onError={() => setBroken(true)} className="h-full w-full object-contain" />
          : <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-ink-3"><ImageOff size={22} /><span className="text-[9px]">预览加载失败</span></div>}
        <span className="absolute left-2 top-2 rounded-md bg-dai/85 px-1.5 py-0.5 text-[9px] font-medium text-paper-raised">第 {index + 1} 页</span>
        <div className="absolute inset-x-2 bottom-2 flex justify-end gap-1 opacity-0 transition group-hover:opacity-100">
          <button type="button" disabled={index === 0} onClick={() => onMove(-1)} aria-label="前移" className="rounded-md bg-paper-raised/90 p-1 text-ink-2 shadow hover:text-ink disabled:opacity-30"><ChevronLeft size={13} /></button>
          <button type="button" disabled={index === total - 1} onClick={() => onMove(1)} aria-label="后移" className="rounded-md bg-paper-raised/90 p-1 text-ink-2 shadow hover:text-ink disabled:opacity-30"><ChevronRight size={13} /></button>
          <button type="button" onClick={onRemove} aria-label="移除" className="rounded-md bg-paper-raised/90 p-1 text-ink-2 shadow hover:text-cinnabar"><X size={13} /></button>
        </div>
      </div>
      <div className="truncate px-2.5 py-1.5 text-[10px] text-ink-2" title={file.name}>{file.name}<span className="ml-1 text-ink-3">{(file.size / 1024 / 1024).toFixed(1)}M</span></div>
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
  return <label className="block"><span className="mb-1.5 block text-xs font-medium text-ink-2">所属试卷</span><select value={value} onChange={event => onChange(event.target.value)} className="field-input">{exams.map(exam => <option key={exam.id} value={exam.id}>{exam.name}（满分 {exam.totalScore} 分）</option>)}{!exams.length && <option value="">请先在「试卷管理」创建试卷</option>}</select></label>
}

export default function Upload({ exams, onUploaded, onNavigate }: { exams: ExamSummary[]; onUploaded: (submissions: Submission[]) => void; onNavigate?: (view: View) => void }) {
  const [mode, setMode] = useState<'single' | 'batch'>('single')
  const [examId, setExamId] = useState(exams[0]?.id || '')
  const [sheets, setSheets] = useState<SheetTemplate[]>([])
  const [sheetId, setSheetId] = useState('')
  const [studentName, setStudentName] = useState('')
  const [singleFiles, setSingleFiles] = useState<File[]>([])
  const [students, setStudents] = useState<StudentDraft[]>([])
  const [rows, setRows] = useState<BatchRow[] | null>(null)
  const [dragging, setDragging] = useState(false)
  const [importing, setImporting] = useState(false)
  const [singleLoading, setSingleLoading] = useState(false)
  const [singleProgress, setSingleProgress] = useState(0)
  const [error, setError] = useState('')
  const folderInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const singleInputRef = useRef<HTMLInputElement>(null)
  const effectiveExamId = examId || exams[0]?.id || ''
  const activeSheet = sheets.find(sheet => sheet.id === sheetId)

  useEffect(() => {
    api.sheets().then(list => {
      setSheets(list)
      setSheetId(current => current || (list.find(sheet => sheet.active && sheet.calibrated)?.id ?? list.find(sheet => sheet.calibrated)?.id ?? ''))
    }).catch(() => setSheets([]))
  }, [])
  const examBoundSheetId = exams.find(exam => exam.id === effectiveExamId)?.sheetId || ''
  useEffect(() => {
    if (!examBoundSheetId) return
    if (sheets.some(sheet => sheet.id === examBoundSheetId && sheet.calibrated)) setSheetId(examBoundSheetId)
  }, [examBoundSheetId, sheets])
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

  const addSingleFiles = (incoming: File[]) => {
    const problem = validateFiles(studentName || '该学生', incoming)
    if (problem) { setError(problem); return }
    setSingleFiles(current => {
      const merged = [...current, ...incoming.filter(f => !current.some(item => item.name === f.name && item.size === f.size))]
      return merged.length > MAX_PAGES ? (setError(`每位学生最多 ${MAX_PAGES} 页`), current) : merged
    })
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
    setError(''); setSingleLoading(true); setSingleProgress(0)
    try {
      const created = await api.upload(effectiveExamId, studentName.trim(), singleFiles, sheetId)
      const graded = await waitForGrading(created.id, setSingleProgress)
      onUploaded([graded])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '批改失败')
    } finally { setSingleLoading(false); setSingleProgress(0) }
  }

  const runBatch = async (drafts: StudentDraft[]) => {
    setError('')
    setRows(drafts.map(d => ({ ...d, status: 'pending' as BatchStatus })))
    const created: { index: number; id: string }[] = []
    for (const [index, draft] of drafts.entries()) {
      try {
        const result = await api.upload(effectiveExamId, draft.name.trim(), draft.files, sheetId)
        created.push({ index, id: result.id })
        setRows(list => list?.map((row, i) => i === index ? { ...row, status: 'grading' as BatchStatus, progress: 0 } : row) || null)
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : '提交失败'
        setRows(list => list?.map((row, i) => i === index ? { ...row, status: 'failed' as BatchStatus, error: message } : row) || null)
      }
    }
    await Promise.all(created.map(async ({ index, id }) => {
      try {
        const detail = await waitForGrading(id, progress => setRows(list => list?.map((row, i) => i === index ? { ...row, progress } : row) || null))
        setRows(list => list?.map((row, i) => i === index ? { ...row, status: 'done' as BatchStatus, score: detail.score, totalScore: detail.totalScore } : row) || null)
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : '批改失败'
        setRows(list => list?.map((row, i) => i === index ? { ...row, status: 'failed' as BatchStatus, error: message } : row) || null)
      }
    }))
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

  const selectCls = 'field-input'
  return (
    <div className="space-y-5 pb-20 lg:pb-0">
      <PageHeader
        title="上传答题卡"
        description="本地 OMR 直接读取填涂：自动定位四角、透视校正后按模板坐标逐题判分，全程不依赖大模型。"
        action={
          <div className="inline-flex rounded-md border border-line bg-paper-sunken/80 p-0.5">
            {([['single', '单个上传'], ['batch', '批量上传']] as const).map(([value, label]) => (
              <button key={value} onClick={() => { setMode(value); setError('') }} className={`h-8 rounded-[5px] px-3.5 text-xs font-medium transition-colors ${mode === value ? 'bg-paper-raised text-ink shadow-sm' : 'text-ink-2 hover:text-ink'}`}>{label}</button>
            ))}
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { title: '纯本地判读', text: '选择题不调用大模型，离线也能完成批改' },
          { title: '过程可解释', text: '每题保留填涂比例、暗色占比与置信度' },
          { title: '异常必复核', text: '空答、多涂、浅涂不会被强行猜测答案' },
        ].map(item => (
          <div key={item.title} className="rounded-md border border-line bg-paper-raised px-4 py-3">
            <p className="text-[13px] font-medium text-ink">{item.title}</p>
            <p className="mt-1 text-xs leading-5 text-ink-2">{item.text}</p>
          </div>
        ))}
      </div>

      <section data-tour="demo-bar" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-line-strong bg-paper-raised/70 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-ink">内置演示数据，可直接试跑</p>
          <p className="mt-1 text-xs leading-5 text-ink-2">
            答题卡模板「英语标准答题卡（演示）」与试卷「英语标准答题卡 · 演示试卷」已预置。下载已填涂的答题卡，选中演示试卷上传即可看到完整批改结果；也可以自己创建试卷、录入标准答案。
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <a href="/demo/answer-sheet-filled.jpg" download title="上传这张已填涂的答题卡即可看到完整批改结果" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-dai px-3 text-xs font-medium text-paper-raised transition-colors hover:bg-dai-hover">
            <Download size={13} />已填涂答题卡
          </a>
        </div>
      </section>

      <section data-tour="upload-exam" className="panel p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <ExamPicker exams={exams} value={effectiveExamId} onChange={setExamId} />
          <div>
            <label htmlFor="sheet-template" className="mb-1.5 block text-xs font-medium text-ink-2">答题卡模板</label>
            <select id="sheet-template" value={sheetId} onChange={event => setSheetId(event.target.value)} className={selectCls}>
              {sheets.map(sheet => <option key={sheet.id} value={sheet.id}>{sheet.name}（{sheet.calibrated ? 'OMR 已标定' : '未标定'}）</option>)}
              {!sheets.length && <option value="">未检测到已导入模板</option>}
            </select>
            <p className={`mt-1.5 text-xs ${selectedSheetReady ? 'text-ink-2' : 'text-rattan'}`}>
              {selectedSheetReady
                ? '模板坐标已就绪，可直接用于本地 OMR 判读；请确认此模板与上传的答题卡是同一张。'
                : '该模板尚未标定坐标，请前往「答题卡管理」完成标定后再选择。'}
            </p>
          </div>
        </div>
      </section>

      <section data-tour="upload-files" className="panel p-5">
        {mode === 'single' ? <>
          <div className="grid items-end gap-4 sm:grid-cols-[240px_minmax(0,1fr)]">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-ink-2">学生姓名</span>
              <input value={studentName} onChange={event => setStudentName(event.target.value)} placeholder="请输入学生姓名" className="field-input" />
            </label>
            <div>
              <span className="mb-1.5 block text-xs font-medium text-ink-2">答题卡图片</span>
              <input ref={singleInputRef} type="file" multiple accept="image/png,image/jpeg,image/webp" className="hidden" onChange={event => { addSingleFiles(Array.from(event.target.files || [])); event.target.value = '' }} />
              <button type="button" onClick={() => singleInputRef.current?.click()} onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); addSingleFiles(Array.from(event.dataTransfer.files)) }} className={`flex h-9 w-full items-center justify-between rounded-md border border-dashed px-3 text-left transition-colors ${dragging ? 'border-dai bg-cinnabar-wash' : 'border-line-strong bg-paper-sunken/40 hover:border-line-strong'}`}>
                <span className="flex items-center gap-2 text-xs font-medium text-ink-2"><ImagePlus size={15} className="text-ink-2" />选择或拖入答题卡图片</span>
                <span className="text-[11px] text-ink-3">已选 {singleFiles.length} / {MAX_PAGES} 页</span>
              </button>
            </div>
          </div>
          {!!singleFiles.length ? (
            <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line/80 pt-4 sm:grid-cols-4 md:grid-cols-6">
              {singleFiles.map((file, index) => <PageThumb key={`${file.name}-${file.size}-${file.lastModified}`} file={file} index={index} total={singleFiles.length} onMove={direction => setSingleFiles(current => { const next = [...current]; const [f] = next.splice(index, 1); next.splice(index + direction, 0, f); return next })} onRemove={() => setSingleFiles(current => current.filter((_, i) => i !== index))} />)}
            </div>
          ) : <p className="mt-4 text-xs text-ink-3">支持 JPG、PNG、WebP，每位学生 1–{MAX_PAGES} 页，单页不超过 15 MB，页面顺序可调整后提交。</p>}
        </> : <>
          <input ref={folderInputRef} type="file" multiple className="hidden" accept="image/png,image/jpeg,image/webp" {...{ webkitdirectory: '' }} onChange={event => { importFiles(Array.from(event.target.files || [])); event.target.value = '' }} />
          <input ref={fileInputRef} type="file" multiple accept="image/png,image/jpeg,image/webp" className="hidden" onChange={event => { importFiles(Array.from(event.target.files || [])); event.target.value = '' }} />
          <button type="button" disabled={importing} onClick={() => folderInputRef.current?.click()} onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={onDrop} className={`flex w-full flex-col items-center justify-center rounded-md border border-dashed py-10 transition-colors disabled:opacity-60 ${dragging ? 'border-dai bg-cinnabar-wash' : 'border-line-strong bg-paper-sunken/40 hover:border-cinnabar/50 hover:bg-cinnabar-wash/40'}`}>
            {importing ? <><Loader2 size={24} className="animate-spin text-cinnabar" /><p className="mt-3 text-[13px] font-medium text-ink-2">正在读取文件夹结构…</p></> : <>
              <FolderUp size={26} strokeWidth={1.6} className="text-ink-2" />
              <p className="mt-3 text-[13px] font-medium text-ink">点击选择文件夹，或将多个学生文件夹拖到此处</p>
              <p className="mt-1.5 text-xs text-ink-3">直接存放图片的文件夹名将作为学生姓名 · 每位 1–{MAX_PAGES} 页 · 单页 ≤ 15 MB</p>
            </>}
          </button>
          {!rows && !!students.length && <>
            <div className="mb-3 mt-5 flex items-center justify-between">
              <span className="text-xs font-medium text-ink-2">已识别 {students.length} 位学生</span>
              <span className="text-[11px] text-ink-3">可修改姓名、调整页序或移除整份</span>
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-md border border-line">
              {students.map((student, studentIndex) => (
                <div key={student.key} className="bg-paper-raised p-4">
                  <div className="flex items-center gap-3">
                    <span className="tnum w-5 font-mono text-xs text-ink-3">{String(studentIndex + 1).padStart(2, '0')}</span>
                    <input value={student.name} onChange={event => patch(student.key, { name: event.target.value })} placeholder="学生姓名（默认取文件夹名）" className="field-input max-w-xs" />
                    <span className="text-xs text-ink-3">{student.files.length} 页</span>
                    {students.length > 1 && <button type="button" onClick={() => setStudents(list => list.filter(s => s.key !== student.key))} aria-label="移除该学生" className="ml-auto rounded-md p-1.5 text-ink-3 hover:bg-cinnabar-wash hover:text-cinnabar"><X size={15} /></button>}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-3 pl-8 sm:grid-cols-4 md:grid-cols-6">
                    {student.files.map((file, index) => <PageThumb key={`${file.name}-${file.size}-${file.lastModified}`} file={file} index={index} total={student.files.length} onMove={direction => move(student.key, index, direction)} onRemove={() => patch(student.key, { files: student.files.filter((_, i) => i !== index) })} />)}
                    {student.files.length < MAX_PAGES && <button type="button" onClick={() => fileInputRef.current?.click()} className="flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-md border border-dashed border-line-strong text-ink-3 transition-colors hover:border-dai hover:text-cinnabar"><Plus size={15} /><span className="text-[10px]">补一页</span></button>}
                  </div>
                </div>
              ))}
            </div>
          </>}
          {rows && <div className="mt-5 overflow-hidden rounded-md border border-line">
            <div className="flex items-center justify-between border-b border-line bg-paper-sunken/40 px-4 py-2.5">
              <h3 className="text-xs font-semibold text-ink">批量批改进度</h3>
              {!finished && <span className="flex items-center gap-1.5 text-xs text-ink-2"><Loader2 size={12} className="animate-spin" />处理中 {rows.filter(r => r.status === 'grading' || r.status === 'pending').length} 位</span>}
            </div>
            <div className="divide-y divide-line/80">{rows.map((row, index) => (
              <div key={row.key} className="flex items-center gap-3 px-4 py-2.5">
                <span className="tnum w-5 font-mono text-xs text-ink-3">{String(index + 1).padStart(2, '0')}</span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{row.name}<span className="ml-2 text-xs font-normal text-ink-3">{row.files.length} 页</span></span>
                {row.status === 'pending' && <span className="text-xs text-ink-2">排队中</span>}
                {row.status === 'grading' && <span className="flex items-center gap-1.5 text-xs text-cinnabar"><Loader2 size={12} className="animate-spin" />批改中{row.progress ? ` ${row.progress}%` : '…'}</span>}
                {row.status === 'done' && <span className="flex items-center gap-1.5 text-xs font-medium text-pine"><CheckCircle2 size={13} />已完成{row.score !== undefined && <b className="tnum"> · {row.score}/{row.totalScore}</b>}</span>}
                {row.status === 'failed' && <span className="flex items-center gap-1.5 text-xs text-cinnabar" title={row.error}><AlertCircle size={13} />{explainError(row.error || '')?.title || row.error || '批改失败'}</span>}
              </div>
            ))}</div>
            {finished && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper-sunken/40 px-4 py-3">
              <p className="text-xs text-ink-2">处理完毕：成功 <b className="tnum text-ink">{doneCount}</b> 位{failedRows.length ? `，失败 ${failedRows.length} 位` : ''}</p>
              <div className="flex items-center gap-2">
                {failedRows.length > 0 && <button onClick={() => runBatch(failedRows)} className="flex h-8 items-center gap-1.5 rounded-md border border-line-strong bg-paper-raised px-3 text-xs font-medium text-ink hover:bg-paper-sunken/60"><RotateCcw size={12} />重试失败</button>}
                {doneCount > 0 && <button onClick={() => onUploaded([])} className="flex h-8 items-center gap-1.5 rounded-md bg-dai px-3.5 text-xs font-medium text-paper-raised hover:bg-dai-hover"><Check size={13} />前往成绩中心复核</button>}
              </div>
            </div>}
          </div>}
        </>}

        {error && <div className="mt-4"><ErrorNotice message={error} onNavigate={onNavigate} /></div>}

        {mode === 'single'
          ? <div className="mt-5 flex items-center justify-end gap-3 border-t border-line/80 pt-4">
              <span className="mr-auto text-xs text-ink-3">{singleFiles.length ? `已选择 ${singleFiles.length} 页，提交后进入后台批改` : '填写姓名并添加答题卡图片后可提交'}</span>
              <button disabled={singleLoading || !exams.length} onClick={submitSingle} className="flex h-9 items-center justify-center gap-2 rounded-md bg-dai px-5 text-[13px] font-medium text-paper-raised transition-colors hover:bg-dai-hover disabled:cursor-not-allowed disabled:opacity-40">{singleLoading ? <><Loader2 size={14} className="animate-spin" />正在批改{singleProgress ? ` ${singleProgress}%` : '…'}</> : '提交批改'}</button>
            </div>
          : !rows && <div className="mt-5 flex items-center justify-end gap-3 border-t border-line/80 pt-4">
              <span className="mr-auto text-xs text-ink-3">{students.length ? `共 ${students.length} 位学生，提交后在后台并行处理` : '导入学生文件夹后可批量提交'}</span>
              <button disabled={!exams.length || !students.length} onClick={submitBatch} className="flex h-9 items-center justify-center gap-2 rounded-md bg-dai px-5 text-[13px] font-medium text-paper-raised transition-colors hover:bg-dai-hover disabled:cursor-not-allowed disabled:opacity-40">开始批量批改{students.length ? `（${students.length} 人）` : ''}</button>
            </div>}
      </section>
    </div>
  )
}
