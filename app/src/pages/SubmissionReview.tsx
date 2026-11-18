import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, CheckCheck, CheckCircle2, ChevronDown, Loader2, Save } from 'lucide-react'
import { api } from '@/lib/api'
import Mascot from '@/components/ui/Mascot'
import SubmissionPages from '@/components/SubmissionPages'
import type { Answer, Submission, SubmissionSummary } from '@/types'

type Edit = { studentAnswer: string; score: number }

const OBJECTIVE = new Set(['single', 'multiple'])
const GREEN = '#3fae87'
const AMBER = '#e8975f'
const BLUE = '#b2556e'

/** 整页 OMR 标记渲染：绿=已自动通过，琥珀=待复核，蓝=当前选中。点击任意框选中该题。 */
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

/** 成绩中心的学生详情视图：答题卡标记 + 逐题复核 + 发布成绩。 */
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
      // 确认后自动跳到下一道待复核题，实现流水线式复核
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
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <button onClick={onBack} className="flex w-fit items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-medium text-slate-600 ring-1 ring-slate-900/[0.08] transition hover:bg-slate-50"><ArrowLeft size={14} />返回成绩列表</button>
      <label className="relative"><span className="mb-2 block text-[10px] font-medium text-slate-400">切换批改记录</span><select value={currentId} onChange={e => setCurrentId(e.target.value)} className="h-10 min-w-64 appearance-none rounded-xl border bg-white pl-3 pr-9 text-xs outline-none focus:border-[#b2556e]">{submissions.map(s => <option key={s.id} value={s.id}>{s.studentName} · {s.examName}</option>)}</select><ChevronDown size={14} className="pointer-events-none absolute bottom-3 right-3 text-slate-400" /></label>
    </div>
    {error && <div className="rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-600">{error}</div>}
    {!detail ? <div className="flex h-80 items-center justify-center"><Loader2 className="animate-spin text-slate-400" /></div> : <><section className="grid gap-4 rounded-2xl bg-white p-5 ring-1 ring-slate-900/[0.04] sm:grid-cols-[1fr_auto_auto_auto] sm:items-center"><div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-base font-semibold text-slate-600">{detail.studentName[0]}</div><div><div className="flex items-center gap-2"><h2 className="text-sm font-semibold">{detail.studentName}</h2>{detail.mode === 'demo' && <span className="rounded bg-amber-50 px-2 py-0.5 text-[9px] text-amber-600">演示结果</span>}</div><p className="mt-1 text-[11px] text-slate-400">{detail.examName}</p></div></div><div className="flex items-center gap-3"><div className="relative flex h-16 w-16 items-center justify-center rounded-full" style={{ background: `conic-gradient(#b2556e ${percent}%, #e8e8ed 0)` }}><div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-xs font-bold">{percent.toFixed(0)}%</div></div><div><p className="text-xl font-semibold">{detail.score}<span className="text-xs font-normal text-slate-400"> / {detail.totalScore}</span></p><p className="mt-1 text-[10px] text-slate-400">当前总分</p></div></div><div className="border-slate-100 sm:border-l sm:pl-6"><p className={`text-sm font-semibold ${pending.length ? 'text-amber-600' : 'text-emerald-600'}`}>{pending.length ? `${pending.length} 道题待复核` : '全部复核完成'}</p><p className="mt-1 text-[10px] text-slate-400">初始分 {detail.aiScore}</p></div><button disabled={detail.status === 'completed' || finalizing} onClick={finalize} className="flex items-center justify-center gap-2 rounded-full bg-[#b2556e] px-5 py-3 text-xs font-semibold text-white hover:bg-[#c2657f] disabled:bg-slate-100 disabled:text-slate-400">{finalizing ? <Loader2 size={15} className="animate-spin" /> : <CheckCheck size={16} />}{detail.status === 'completed' ? '成绩已发布' : '发布最终成绩'}</button></section>
      {justPublished ? (() => {
        const next = submissions.find(s => s.status === 'reviewing' && s.id !== detail.id)
        return <section className="mx-auto max-w-lg rounded-3xl bg-white px-8 py-14 text-center ring-1 ring-slate-900/[0.04]">
          <Mascot pose="cheer" className="mx-auto h-40" />
          <h2 className="mt-5 text-2xl font-semibold tracking-tight text-slate-950">成绩已发布</h2>
          <p className="mt-2 text-sm text-slate-500">{detail.studentName} · 最终得分 <b className="text-slate-900">{detail.score}</b> / {detail.totalScore}</p>
          <p className="mt-6 text-xs leading-6 text-slate-400">每一份认真都值得被看见。<br />老师，辛苦了！</p>
          <div className="mt-8 flex flex-col items-center gap-3">
            {next && <button onClick={() => setCurrentId(next.id)} className="flex h-11 items-center gap-2 rounded-full bg-[#b2556e] px-6 text-xs font-semibold text-white hover:bg-[#c2657f]">复核下一位 · {next.studentName}</button>}
            <button onClick={onBack} className="text-xs text-slate-400 hover:text-slate-600">{next ? '返回成绩列表' : '全部学生已发布，返回成绩列表'}</button>
          </div>
        </section>
      })() : <>{noMarks && <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-700"><AlertTriangle size={14} />该记录未保存 OMR 填涂标记：可能是旧版本数据，也可能是上传图片定位失败（四角定位块需完整清晰入镜）。确认所用答题卡模板正确后重新上传批改即可显示填涂标记。</div>}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(300px,0.85fr)_minmax(520px,1.35fr)]">
        <div className="space-y-3">
          <SubmissionPages key={detail.id} imageUrls={detail.imageUrls?.length ? detail.imageUrls : [detail.imageUrl]} studentName={detail.studentName} activePage={selected?.detail?.pageIndex} activeKey={selectedIdLocal} renderOverlay={page => marksByPage.has(page) ? <SheetMarks answers={marksByPage.get(page)!} selectedId={selectedIdLocal} onSelect={select} /> : null} />
          <div className="flex items-center gap-4 px-1 text-[10px] text-slate-400"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: GREEN }} />已自动通过</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: AMBER }} />待复核</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: BLUE }} />当前选中</span><span className="ml-auto">点击标记框即可复核该题</span></div>
        </div>
        <div className="space-y-5">
          <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-900/[0.04]">
            <div className="flex items-center justify-between border-b px-5 py-4"><h3 className="flex items-center gap-2 text-xs font-semibold"><Mascot pose={pending.length ? 'work' : 'cheer'} className="h-8 w-8" />{pending.length ? '小阅陪你复核' : '复核完成'}</h3><p className="text-[10px] text-slate-400">{pending.length ? `还剩 ${pending.length} 道，确认后自动下一题` : '已全部确认'}</p></div>
            {pending.length ? <div className="flex flex-wrap gap-1.5 p-4">{pending.map(a => <button key={a.id} onClick={() => select(a)} className={`flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors ${selectedIdLocal === a.id ? 'bg-[#b2556e] text-white' : 'bg-amber-50 text-amber-700 hover:bg-amber-100'}`}>{a.number}<span className="text-[9px] font-normal opacity-80">{typeLabel(a)}</span></button>)}</div> : <div className="flex items-center gap-2 px-5 py-6 text-xs text-emerald-600"><CheckCircle2 size={15} />全部题目已确认，可以发布成绩</div>}
          </section>
          {selected && (() => {
            const a = selected; const edit = editOf(a)
            const optionLetters = a.detail?.options?.map(o => o.option) || ['A', 'B', 'C', 'D']
            const picked = new Set(edit.studentAnswer.replace(/[^A-Z]/gi, '').toUpperCase().split(''))
            const setOption = (letter: string) => {
              if (a.type === 'multiple') { const next = new Set(picked); if (next.has(letter)) { next.delete(letter) } else { next.add(letter) }; update(a, { studentAnswer: [...next].sort().join('') }) } else { update(a, { studentAnswer: letter }) }
            }
            return <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-900/[0.04]">
              <div className="flex flex-wrap items-center gap-2 border-b px-5 py-4">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#b2556e] text-xs font-semibold text-white">{a.number}</span>
                <span className="text-xs font-semibold text-slate-600">{a.section}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] text-slate-400">{typeLabel(a)}</span>
                {a.needsReview ? <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-[9px] font-medium text-amber-700"><AlertTriangle size={10} />待复核</span> : <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[9px] text-emerald-600"><Check size={10} />已确认</span>}
                <span className="ml-auto text-[10px] text-slate-400">置信度 <b className={a.confidence < .85 ? 'text-amber-500' : 'text-emerald-500'}>{(a.confidence * 100).toFixed(0)}%</b></span>
              </div>
              <div className="space-y-4 p-5">
                {OBJECTIVE.has(a.type) ? <div><span className="mb-2 block text-[10px] text-slate-400">学生答案{a.type === 'multiple' ? '（可多选）' : ''} · 标准答案 <b className="text-slate-700">{a.correctAnswer || '—'}</b></span><div className="flex flex-wrap gap-2">{optionLetters.map(letter => { const active = picked.has(letter); return <button key={letter} onClick={() => setOption(letter)} className={`flex h-11 w-11 items-center justify-center rounded-xl border text-sm font-semibold transition-colors ${active ? 'border-[#b2556e] bg-[#b2556e] text-white' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-400'}`}>{letter}</button> })}<button onClick={() => update(a, { studentAnswer: '' })} className="flex h-11 items-center rounded-xl border border-slate-200 px-3 text-[10px] text-slate-400 hover:border-slate-400">清空</button></div></div>
                  : <label className="block"><span className="mb-1.5 block text-[10px] text-slate-400">学生答案</span>{a.type === 'essay' ? <textarea rows={6} value={edit.studentAnswer} onChange={e => update(a, { studentAnswer: e.target.value })} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs leading-6 outline-none focus:border-[#b2556e]" /> : <input value={edit.studentAnswer} onChange={e => update(a, { studentAnswer: e.target.value })} placeholder="未识别到答案" className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium outline-none focus:border-[#b2556e]" />}</label>}
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <label><span className="mb-1.5 block text-[10px] text-slate-400">得分 / {a.maxScore}</span><input type="number" min={0} max={a.maxScore} step={0.5} value={edit.score} onChange={e => update(a, { score: Number(e.target.value) })} className={`h-10 w-24 rounded-xl border border-slate-200 bg-white px-3 text-center text-sm font-bold outline-none focus:border-[#b2556e] ${edit.score >= a.maxScore ? 'text-emerald-600' : edit.score === 0 ? 'text-rose-500' : 'text-amber-600'}`} /></label>
                  <button disabled={savingId === a.id || detail.status === 'completed'} onClick={() => save(a)} className="flex items-center gap-1.5 rounded-full bg-[#b2556e] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#c2657f] disabled:bg-slate-100 disabled:text-slate-400">{savingId === a.id ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}确认，下一题</button>
                </div>
                {a.feedback && <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-[10px] leading-5 text-slate-500">{a.feedback}</p>}
              </div>
            </section>
          })()}
          {!selected && <div className="rounded-2xl border border-dashed bg-white/60 py-8 text-center"><Mascot pose="wait" className="mx-auto h-28" /><p className="mt-2 text-xs text-slate-400">{pending.length ? '点击答题卡上的琥珀色框，或从上方队列选择题目' : '全部题目已确认，可以发布成绩了'}</p></div>}
          <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-900/[0.04]"><button onClick={() => setShowAll(v => !v)} className="flex w-full items-center justify-between px-5 py-4 text-xs font-semibold">全部题目<span className="text-[10px] font-normal text-slate-400">{showAll ? '收起' : `展开 ${detail.answers.length} 道`}</span></button>
            {showAll && <div className="border-t">{detail.answers.map(a => <button key={a.id} onClick={() => select(a)} className={`flex w-full items-center gap-2.5 border-b border-slate-100 px-5 py-2.5 text-left last:border-0 ${selectedIdLocal === a.id ? 'bg-[#b2556e]/[0.05]' : ''}`}><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold ${a.needsReview ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>{a.number}</span><span className="text-[10px] text-slate-400">{typeLabel(a)}</span><span className="text-xs font-semibold tracking-widest text-slate-600">{a.studentAnswer || '—'}</span>{a.needsReview ? <AlertTriangle size={11} className="text-amber-500" /> : <Check size={11} className="text-emerald-500" />}<span className="ml-auto text-[10px] text-slate-400">{a.score} / {a.maxScore}</span></button>)}</div>}
          </section>
        </div>
      </div></>}</>}
    {!submissions.length && <div className="rounded-2xl border bg-white py-20 text-center"><CheckCircle2 className="mx-auto mb-3 text-slate-300" size={36} /><p className="text-sm text-slate-400">暂无待复核的批改记录</p></div>}
  </div>
}
