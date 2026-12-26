﻿﻿﻿﻿﻿﻿﻿import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, CheckCheck, CheckCircle2, ChevronDown, Loader2, Save } from 'lucide-react'
import { api } from '@/lib/api'
import SubmissionPages from '@/components/SubmissionPages'
import type { Answer, Submission, SubmissionSummary } from '@/types'

type Edit = { studentAnswer: string; score: number }

const OBJECTIVE = new Set(['single', 'multiple'])
const GREEN = '#446B58'
const AMBER = '#9F7A41'
const BLUE = '#344E50'

function SheetMarks({ answers, selectedId, onSelect }: { answers: Answer[]; selectedId: string; onSelect: (a: Answer) => void }) {
  const size = answers[0]?.detail?.imageSize
  if (!size?.width || !size?.height) return null
  const sw = Math.max(2, Math.round(size.width / 520))
  return (
    <svg viewBox={`0 0 ${size.width} ${size.height}`} preserveAspectRatio="xMidYMid meet" className="h-full w-full" style={{ pointerEvents: 'none' }}>
      {answers.map(a => {
        const d = a.detail!
        if (!d.options?.length) return null
        const selected = a.id === selectedId
        const color = selected ? BLUE : a.needsReview ? AMBER : GREEN
        return (
          <g key={a.id}>
            {d.options.map(o => {
              const [l, t, r, b] = o.bbox
              const marked = o.status === 'marked'
              return (
                <rect key={o.option} x={l} y={t} width={Math.max(1, r - l)} height={Math.max(1, b - t)} rx={sw * 2}
                  fill={marked ? `${color}2e` : 'none'}
                  stroke={o.status === 'ambiguous' ? AMBER : color}
                  strokeOpacity={marked || selected || a.needsReview ? 1 : 0.55}
                  strokeWidth={selected ? sw + 1.5 : sw}
                  style={{ pointerEvents: 'auto', cursor: 'pointer' }}
                  onClick={() => onSelect(a)}
                />
              )
            })}
            {selected && <text x={d.options[0].bbox[0]} y={Math.max(sw * 6, d.options[0].bbox[1] - sw * 4)} fontSize={size.width / 30} fontWeight={700} fill={BLUE}>第{a.number}题</text>}
          </g>
        )
      })}
    </svg>
  )
}

const typeLabel = (a: Answer) => a.type === 'essay' ? '作文' : a.type === 'fill' ? '填空' : a.type === 'multiple' ? '多选' : '单选'

export default function SubmissionReview({ submissions, focusId, onBack, onChanged }: { submissions: SubmissionSummary[]; focusId: string; onBack: () => void; onChanged: () => Promise<void> }) {
  const [currentId, setCurrentId] = useState(focusId || submissions[0]?.id || '')
  const [detail, setDetail] = useState<Submission | null>(null)
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [selectedIdLocal, setSelectedIdLocal] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [savingId, setSavingId] = useState('')
  const [finalizing, setFinalizing] = useState(false)
  const [justPublished, setJustPublished] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { if (focusId) setCurrentId(focusId) }, [focusId])
  useEffect(() => { if (!currentId && submissions[0]) setCurrentId(submissions[0].id) }, [submissions, currentId])
  useEffect(() => { if (currentId) { setDetail(null); setEdits({}); setError(''); setSelectedIdLocal(''); setShowAll(false); setJustPublished(false); api.submission(currentId).then(setDetail).catch(e => setError(e.message)) } }, [currentId])
  const editOf = (a: Answer) => edits[a.id] || { studentAnswer: a.studentAnswer, score: a.score }
  const update = (a: Answer, data: Partial<Edit>) => setEdits(items => ({ ...items, [a.id]: { ...editOf(a), ...data } }))
  const save = async (a: Answer) => {
    if (!detail) return; setSavingId(a.id); setError('')
    try {
      const edit = editOf(a)
      const updated = await api.review(detail.id, a.id, { studentAnswer: edit.studentAnswer, score: edit.score, reviewed: true })
      setDetail(updated)
      setEdits(items => { const next = { ...items }; delete next[a.id]; return next })
      const nextPending = updated.answers.find(item => item.needsReview)
      setSelectedIdLocal(nextPending?.id || '')
      await onChanged()
    } catch (e) { setError(e instanceof Error ? e.message : '保存失败') } finally { setSavingId('') }
  }
  const finalize = async () => {
    if (!detail) return; setFinalizing(true); setError('')
    try { setDetail(await api.finalize(detail.id)); setJustPublished(true); await onChanged() } catch (e) { setError(e instanceof Error ? e.message : '发布失败') } finally { setFinalizing(false) }
  }

  const percent = detail ? detail.score / detail.totalScore * 100 : 0
  const pending = useMemo(() => detail?.answers.filter(a => a.needsReview) || [], [detail])
  const markedAnswers = useMemo(() => detail?.answers.filter(a => a.detail?.engine === 'omr' && a.detail.options?.length) || [], [detail])
  const marksByPage = useMemo(() => {
    const map = new Map<number, Answer[]>()
    for (const a of markedAnswers) { const page = a.detail?.pageIndex ?? 0; map.set(page, [...(map.get(page) || []), a]) }
    return map
  }, [markedAnswers])
  const selected = detail?.answers.find(a => a.id === selectedIdLocal) || null
  const select = (a: Answer) => setSelectedIdLocal(a.id)
  const noMarks = !!detail && !markedAnswers.length && detail.answers.some(a => OBJECTIVE.has(a.type))

  return <div className="space-y-5 pb-20 lg:pb-0">
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="flex items-center gap-1.5 rounded-md border border-line-strong bg-paper-raised px-3 py-1.5 text-xs font-medium text-ink-2 transition-colors hover:bg-paper-sunken/50"><ArrowLeft size={13} />返回成绩列表</button>
        <span className="text-xs font-medium text-ink-2">逐题复核</span>
      </div>
      <label className="relative block"><span className="mb-1 block text-[11px] text-ink-3">切换批改记录</span><select value={currentId} onChange={e => setCurrentId(e.target.value)} className="field-input min-w-64 appearance-none pr-8">{submissions.map(s => <option key={s.id} value={s.id}>{s.studentName} · {s.examName}</option>)}</select><ChevronDown size={14} className="pointer-events-none absolute bottom-3 right-3 text-ink-3" /></label>
    </div>
    {error && <div className="rounded-md border border-cinnabar/25 bg-cinnabar-wash/70 px-4 py-2.5 text-xs text-cinnabar-hover">{error}</div>}
    {!detail ? <div className="flex h-80 items-center justify-center"><Loader2 className="animate-spin text-ink-3" /></div> : <>
      <section className="panel grid gap-4 px-5 py-4 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center sm:gap-6">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-ink">{detail.studentName}</h2>
            {detail.mode === 'demo' && <span className="rounded bg-rattan-wash px-1.5 py-0.5 text-[10px] text-rattan">演示结果</span>}
          </div>
          <p className="mt-1 text-xs text-ink-2">{detail.examName}</p>
        </div>
        <div className="border-line sm:border-l sm:pl-6">
          <div className="flex items-baseline gap-2"><p className="tnum text-2xl font-semibold text-ink">{detail.score}<span className="ml-1 text-xs font-normal text-ink-3">/ {detail.totalScore}</span></p><span className="tnum text-xs text-ink-2">({percent.toFixed(0)}%)</span></div>
          <p className="mt-0.5 text-[11px] text-ink-3">当前总分 · 初评 {detail.aiScore}</p>
        </div>
        <div className="border-line sm:border-l sm:pl-6">
          <p className={`text-[13px] font-medium ${pending.length ? 'text-rattan' : 'text-pine'}`}>{pending.length ? `${pending.length} 道题待复核` : '全部题目已确认'}</p>
          <p className="mt-0.5 text-[11px] text-ink-3">{detail.status === 'completed' ? '成绩已对外发布' : '发布前请确认全部修改'}</p>
        </div>
        <button disabled={detail.status === 'completed' || finalizing} onClick={finalize} className="flex h-9 items-center justify-center gap-1.5 rounded-md bg-dai px-4 text-[13px] font-medium text-paper-raised transition-colors hover:bg-dai-hover disabled:bg-paper-sunken/80 disabled:text-ink-3">{finalizing ? <Loader2 size={14} className="animate-spin" /> : <CheckCheck size={15} />}{detail.status === 'completed' ? '成绩已发布' : '发布最终成绩'}</button>
      </section>
      {justPublished ? (() => {
        const next = submissions.find(s => s.status === 'reviewing' && s.id !== detail.id)
        return <section className="panel mx-auto max-w-md px-8 py-12 text-center">
          <CheckCircle2 className="mx-auto text-pine" size={36} strokeWidth={1.6} />
          <h2 className="mt-4 text-lg font-semibold text-ink">成绩已发布</h2>
          <p className="mt-2 text-[13px] text-ink-2">{detail.studentName} · 最终得分 <b className="tnum text-ink">{detail.score}</b> / {detail.totalScore}</p>
          <div className="mt-7 flex flex-col items-center gap-3">
            {next && <button onClick={() => { setJustPublished(false); setCurrentId(next.id) }} className="flex h-9 items-center gap-2 rounded-md bg-dai px-5 text-xs font-medium text-paper-raised hover:bg-dai-hover">复核下一位：{next.studentName}</button>}
            <button onClick={onBack} className="text-xs text-ink-2 hover:text-ink">{next ? '返回成绩列表' : '全部学生已发布，返回成绩列表'}</button>
          </div>
        </section>
      })() : <>{noMarks && <div className="flex items-start gap-2 rounded-md border border-rattan/30 bg-rattan-wash px-4 py-3 text-xs leading-5 text-rattan"><AlertTriangle size={14} className="mt-0.5 shrink-0" />该记录未保存 OMR 填涂标记：可能是旧版本数据，也可能是上传图片定位失败（四角定位块需完整清晰入镜）。确认所用答题卡模板正确后重新上传批改即可显示填涂标记。</div>}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(300px,0.85fr)_minmax(480px,1.15fr)]">
        <div className="space-y-2.5">
          <SubmissionPages key={detail.id} imageUrls={detail.imageUrls?.length ? detail.imageUrls : [detail.imageUrl]} studentName={detail.studentName} activePage={selected?.detail?.pageIndex} activeKey={selectedIdLocal} renderOverlay={page => marksByPage.has(page) ? <SheetMarks answers={marksByPage.get(page)!} selectedId={selectedIdLocal} onSelect={select} /> : null} />
          <div className="flex flex-wrap items-center gap-4 px-1 text-[11px] text-ink-2"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: GREEN }} />已自动通过</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: AMBER }} />待复核</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: BLUE }} />当前选中</span><span className="ml-auto">点击标记框即可定位题目</span></div>
        </div>
        <div className="space-y-4">
          <section className="panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3"><h3 className="text-[13px] font-semibold text-ink">待复核队列</h3><p className="text-xs text-ink-2">{pending.length ? `还剩 ${pending.length} 道 · 确认后自动跳转下一题` : '已全部确认'}</p></div>
            {pending.length ? <div className="flex flex-wrap gap-1.5 p-4">{pending.map(a => <button key={a.id} onClick={() => select(a)} className={`tnum flex h-8 min-w-8 items-center justify-center gap-1 rounded-md border px-2 text-xs font-semibold transition-colors ${selectedIdLocal === a.id ? 'border-dai bg-dai text-paper-raised' : 'border-rattan/30 bg-rattan-wash text-rattan hover:bg-rattan-wash'}`}>{a.number}<span className="text-[10px] font-normal opacity-80">{typeLabel(a)}</span></button>)}</div> : <div className="flex items-center gap-2 px-4 py-4 text-xs text-pine"><CheckCircle2 size={14} />全部题目已确认，可以发布成绩</div>}
          </section>
          {selected && (() => {
            const a = selected; const edit = editOf(a)
            const optionLetters = a.detail?.options?.map(o => o.option) || ['A', 'B', 'C', 'D']
            const picked = new Set(edit.studentAnswer.replace(/[^A-Z]/gi, '').toUpperCase().split(''))
            const setOption = (letter: string) => {
              if (a.type === 'multiple') { const next = new Set(picked); if (next.has(letter)) { next.delete(letter) } else { next.add(letter) }; update(a, { studentAnswer: [...next].sort().join('') }) } else { update(a, { studentAnswer: letter }) }
            }
            return <section className="panel overflow-hidden">
              <div className="flex flex-wrap items-center gap-2 border-b border-line bg-paper-sunken/40 px-4 py-3">
                <span className="tnum flex h-6 min-w-6 items-center justify-center rounded bg-dai px-1.5 text-xs font-semibold text-paper-raised">{a.number}</span>
                <span className="text-xs font-medium text-ink-2">{a.section}</span>
                <span className="rounded border border-line bg-paper-raised px-1.5 py-0.5 text-[10px] text-ink-2">{typeLabel(a)}</span>
                {a.needsReview ? <span className="rounded bg-rattan-wash px-1.5 py-0.5 text-[10px] font-medium text-rattan">待复核</span> : <span className="rounded bg-pine-wash px-1.5 py-0.5 text-[10px] font-medium text-pine">已确认</span>}
                <span className="tnum ml-auto text-[11px] text-ink-2">置信度 <b className={a.confidence < .85 ? 'text-rattan' : 'text-pine'}>{(a.confidence * 100).toFixed(0)}%</b></span>
              </div>
              <div className="space-y-4 p-4">
                {OBJECTIVE.has(a.type) ? <div><span className="mb-2 block text-xs text-ink-2">学生答案{a.type === 'multiple' ? '（可多选）' : ''} · 标准答案 <b className="font-semibold text-ink">{a.correctAnswer || '—'}</b></span><div className="flex flex-wrap gap-2">{optionLetters.map(letter => { const active = picked.has(letter); return <button key={letter} onClick={() => setOption(letter)} className={`flex h-10 w-10 items-center justify-center rounded-md border text-sm font-semibold transition-colors ${active ? 'border-dai bg-dai text-paper-raised' : 'border-line-strong bg-paper-raised text-ink-2 hover:border-ink-3'}`}>{letter}</button> })}<button onClick={() => update(a, { studentAnswer: '' })} className="flex h-10 items-center rounded-md border border-line-strong px-3 text-xs text-ink-2 hover:border-ink-3">清空</button></div></div>
                  : <label className="block"><span className="mb-1.5 block text-xs text-ink-2">学生答案</span>{a.type === 'essay' ? <textarea rows={6} value={edit.studentAnswer} onChange={e => update(a, { studentAnswer: e.target.value })} className="w-full rounded-md border border-line-strong bg-paper-raised p-3 text-xs leading-6 outline-none focus:border-dai" /> : <input value={edit.studentAnswer} onChange={e => update(a, { studentAnswer: e.target.value })} placeholder="未识别到答案" className="field-input" />}</label>}
                <div className="flex flex-wrap items-end justify-between gap-3 border-t border-line/80 pt-3">
                  <label><span className="mb-1.5 block text-xs text-ink-2">得分（满分 {a.maxScore}）</span><input type="number" min={0} max={a.maxScore} step={0.5} value={edit.score} onChange={e => update(a, { score: Number(e.target.value) })} className={`tnum h-9 w-24 rounded-md border border-line-strong bg-paper-raised px-3 text-center text-sm font-semibold outline-none focus:border-dai ${edit.score >= a.maxScore ? 'text-pine' : edit.score === 0 ? 'text-cinnabar' : 'text-rattan'}`} /></label>
                  <button disabled={savingId === a.id || detail.status === 'completed'} onClick={() => save(a)} className="flex h-9 items-center gap-1.5 rounded-md bg-dai px-4 text-[13px] font-medium text-paper-raised transition-colors hover:bg-dai-hover disabled:bg-paper-sunken/80 disabled:text-ink-3">{savingId === a.id ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}确认并下一题</button>
                </div>
                {a.feedback && <p className="rounded-md bg-paper-sunken/50 px-3 py-2 text-xs leading-5 text-ink-2">{a.feedback}</p>}
              </div>
            </section>
          })()}
          {!selected && <div className="rounded-md border border-dashed border-line-strong bg-paper-raised py-10 text-center"><p className="text-xs text-ink-2">{pending.length ? '点击原卷上的琥珀色标记框，或从上方队列选择题目进行复核' : '全部题目已确认，可点击右上角「发布最终成绩」'}</p></div>}
          <section className="panel overflow-hidden"><button onClick={() => setShowAll(v => !v)} className="flex w-full items-center justify-between px-4 py-3 text-xs font-semibold text-ink hover:bg-paper-sunken/40">全部题目明细<span className="text-[11px] font-normal text-ink-3">{showAll ? '收起' : `展开 ${detail.answers.length} 道`}</span></button>
            {showAll && <div className="border-t border-line">{detail.answers.map(a => <button key={a.id} onClick={() => select(a)} className={`flex w-full items-center gap-2.5 border-b border-line/80 px-4 py-2 text-left last:border-0 ${selectedIdLocal === a.id ? 'bg-cinnabar-wash/60' : 'hover:bg-paper-sunken/40'}`}><span className={`tnum flex h-6 w-6 shrink-0 items-center justify-center rounded text-[11px] font-semibold ${a.needsReview ? 'bg-rattan-wash text-rattan' : 'bg-paper-sunken/70 text-ink-2'}`}>{a.number}</span><span className="text-[11px] text-ink-3">{typeLabel(a)}</span><span className="font-mono text-xs font-medium tracking-wider text-ink">{a.studentAnswer || '—'}</span>{a.needsReview ? <AlertTriangle size={11} className="text-rattan" /> : <Check size={11} className="text-pine" />}<span className="tnum ml-auto text-xs text-ink-2">{a.score} / {a.maxScore}</span></button>)}</div>}
          </section>
        </div>
      </div></>}</>}
    {!submissions.length && <div className="panel py-20 text-center"><p className="text-[13px] text-ink-2">暂无待复核的批改记录</p></div>}
  </div>
}
