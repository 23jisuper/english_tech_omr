﻿﻿﻿﻿﻿﻿﻿import { useEffect, useMemo, useState } from 'react'
import { ArrowDownToLine, Search, Trash2 } from 'lucide-react'
import { api, formatDate } from '@/lib/api'
import SubmissionReview from '@/pages/SubmissionReview'
import type { ExamSummary, SubmissionSummary } from '@/types'

type ExamGroup = { examId: string; examName: string; totalScore: number; items: SubmissionSummary[] }

const rate = (s: SubmissionSummary) => s.score / s.totalScore * 100

export default function Results({ submissions, exams, focusRequest, onChanged }: { submissions: SubmissionSummary[]; exams: ExamSummary[]; focusRequest: string; onChanged: () => Promise<void> }) {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'reviewing' | 'completed'>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [retryingId, setRetryingId] = useState<string | null>(null)
  useEffect(() => { if (focusRequest) setFocusId(focusRequest) }, [focusRequest])
  const searching = query.trim().length > 0
  const examMap = useMemo(() => new Map(exams.map(exam => [exam.id, exam])), [exams])

  const groups = useMemo<ExamGroup[]>(() => {
    const map = new Map<string, ExamGroup>()
    for (const s of submissions) {
      const group = map.get(s.examId) || { examId: s.examId, examName: s.examName, totalScore: s.totalScore, items: [] }
      group.items.push(s)
      map.set(s.examId, group)
    }
    return [...map.values()].sort((a, b) => Math.max(...b.items.map(s => Date.parse(s.createdAt))) - Math.max(...a.items.map(s => Date.parse(s.createdAt))))
  }, [submissions])

  const activeGroup = groups.find(group => group.examId === selectedId) ?? groups[0]
  const keyword = query.trim().toLowerCase()
  const scope = useMemo(
    () => searching ? submissions.filter(s => `${s.studentName}${s.examName}`.toLowerCase().includes(keyword)) : activeGroup?.items ?? [],
    [searching, submissions, keyword, activeGroup],
  )

  const gradedSubmissions = submissions.filter(s => s.status === 'completed' || s.status === 'reviewing')
  const average = gradedSubmissions.length ? gradedSubmissions.reduce((sum, s) => sum + rate(s), 0) / gradedSubmissions.length : 0
  const highest = gradedSubmissions.length ? Math.max(...gradedSubmissions.map(rate)) : 0
  const stats = [
    { label: '累计批改', value: gradedSubmissions.length, suffix: '人次' },
    { label: '最高得分率', value: highest.toFixed(1), suffix: '%' },
    { label: '平均得分率', value: average.toFixed(1), suffix: '%' },
  ]

  const groupStats = (items: SubmissionSummary[]) => ({
    count: items.length,
    average: items.reduce((sum, s) => sum + rate(s), 0) / items.length,
    reviewing: items.filter(s => s.status !== 'completed').length,
    latest: items.reduce((a, b) => b.createdAt > a.createdAt ? b : a).createdAt,
  })

  const exportCsv = (items: SubmissionSummary[], examName: string) => {
    const header = ['学生姓名', '得分', '满分', '得分率', '状态', '批改时间']
    const body = items.map(s => [
      s.studentName, s.score, s.totalScore,
      `${rate(s).toFixed(1)}%`,
      s.status === 'completed' ? '已发布' : s.status === 'reviewing' ? '复核中' : s.status === 'failed' ? '批改失败' : '批改中',
      formatDate(s.createdAt),
    ])
    const csv = '﻿' + [header, ...body].map(row => row.map(cell => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = `成绩-${examName}.csv`; a.click(); URL.revokeObjectURL(url)
  }

  const retry = async (s: SubmissionSummary) => {
    setRetryingId(s.id)
    try {
      await api.retrySubmission(s.id)
      await onChanged()
    } finally { setRetryingId(null) }
  }

  const remove = async (s: SubmissionSummary) => {    if (!window.confirm(`确定删除 ${s.studentName} 在「${s.examName}」中的批改记录吗？答题卡图片与逐题结果将一并删除，无法恢复。`)) return
    setDeletingId(s.id)
    try {
      await api.deleteSubmission(s.id)
      if (focusId === s.id) setFocusId(null)
      await onChanged()
    } finally { setDeletingId(null) }
  }

  const statusBadge = (s: SubmissionSummary) => {
    if (s.status === 'completed') return <span className="status-mark text-pine">已发布</span>
    if (s.status === 'failed') return <span className="status-mark text-cinnabar">批改失败</span>
    if (s.status === 'reviewing') return <span className="status-mark text-rattan">{s.reviewCount > 0 ? `${s.reviewCount} 题待复核` : '待复核'}</span>
    return <span className="status-mark text-ink-3">{s.status === 'pending' ? '排队中' : `批改中 ${s.progress ?? 0}%`}</span>
  }

  const table = (items: SubmissionSummary[], showExam: boolean) => <div className="overflow-x-auto">
    <table className={`w-full ${showExam ? 'min-w-[760px]' : 'min-w-[660px]'} text-left`}>
      <thead className="book-thead"><tr>{['学生', ...(showExam ? ['试卷'] : []), '成绩', '得分率', '状态', '批改时间', '操作'].map(h => <th key={h} className="px-4 py-2.5 font-medium first:pl-5 last:pr-5">{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-line/80">
        {items.map(s => {
          const percent = rate(s)
          const pending = s.status === 'pending' || s.status === 'grading' || s.status === 'failed'
          return <tr key={s.id} onClick={() => setFocusId(s.id)} className="cursor-pointer text-xs transition-colors hover:bg-paper-sunken/40">
            <td className="py-3 pl-5 pr-4 font-medium text-ink">{s.studentName}</td>
            {showExam && <td className="max-w-56 truncate px-4 py-3 text-ink-2">{s.examName}</td>}
            <td className="tnum px-4 py-3">{pending && s.score === 0 ? <span className="text-ink-3">—</span> : <><b className="text-[13px] font-semibold text-ink">{s.score}</b><span className="text-ink-3"> / {s.totalScore}</span></>}</td>
            <td className="px-4 py-3"><div className="flex items-center gap-2.5"><div className="h-1 w-16 overflow-hidden rounded-none bg-paper-sunken/80"><div className="h-full bg-dai" style={{ width: `${pending ? 0 : percent}%` }} /></div><span className="tnum text-[11px] text-ink-2">{pending ? '—' : `${percent.toFixed(1)}%`}</span></div></td>
            <td className="px-4 py-3">{statusBadge(s)}</td>
            <td className="tnum px-4 py-3 text-ink-2">{formatDate(s.createdAt)}</td>
            <td className="px-4 py-3 pr-5" onClick={e => e.stopPropagation()}><div className="flex items-center justify-end gap-1.5">
              {s.status === 'failed' && <button onClick={() => void retry(s)} disabled={retryingId === s.id} title="重新批改该份答题卡" className="rounded px-1.5 py-1 text-[11px] font-medium text-cinnabar hover:bg-cinnabar-wash disabled:opacity-40">{retryingId === s.id ? '提交中' : '重试'}</button>}
              <button onClick={() => setFocusId(s.id)} className="rounded px-1.5 py-1 text-[11px] font-medium text-ink-2 hover:bg-paper-sunken/70">查看</button>
              <button onClick={() => void remove(s)} disabled={deletingId === s.id} aria-label={`删除 ${s.studentName} 的成绩`} title="删除该记录" className="rounded p-1 text-ink-3 transition-colors hover:bg-cinnabar-wash hover:text-cinnabar disabled:opacity-40"><Trash2 size={13} /></button>
            </div></td>
          </tr>
        })}
      </tbody>
    </table>
    {!items.length && <div className="py-14 text-center text-[13px] text-ink-3">{searching ? '没有匹配的成绩记录' : statusFilter !== 'all' ? '该状态下暂无成绩记录' : '该试卷暂无成绩记录'}</div>}
  </div>

  if (focusId) return <SubmissionReview submissions={submissions} focusId={focusId} onBack={() => setFocusId(null)} onChanged={onChanged} />

  return <div className="space-y-5 pb-20 lg:pb-0">
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
      <div>
        <h1 className="font-serif text-[23px] font-semibold tracking-[0.08em] text-ink">成绩中心</h1>
        <p className="mt-1 text-[13px] text-ink-2">按试卷核对与发布成绩，点击任意记录进入原卷对照复核。</p>
      </div>
      <label className="flex h-9 items-center gap-2 rounded-md border border-line-strong bg-paper-raised px-3 focus-within:border-dai focus-within:ring-2 focus-within:ring-dai/10 sm:w-64"><Search size={14} className="text-ink-3" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索学生姓名或试卷" className="w-full bg-transparent text-xs text-ink outline-none placeholder:text-ink-3" /></label>
    </div>

    <div data-tour="result-list" className="panel grid grid-cols-3 divide-x divide-line">
      {stats.map(item => <div key={item.label} className="px-5 py-4"><p className="text-xs text-ink-2">{item.label}</p><p className="tnum mt-1.5 font-serif text-[26px] font-semibold tracking-wide text-ink">{item.value}<span className="ml-1 text-xs font-normal text-ink-3">{item.suffix}</span></p></div>)}
    </div>

    {searching ? <section className="panel overflow-hidden">
      <div className="border-b border-line px-5 py-3 text-sm font-semibold">搜索结果 · <span className="tnum">{scope.length}</span> 条</div>
      {table(scope, true)}
    </section> : !groups.length ? <section className="panel py-16 text-center text-[13px] text-ink-3">暂无成绩记录，上传答题卡批改后将在此归档。</section> : <div className="grid items-start gap-5 xl:grid-cols-[310px_minmax(0,1fr)]">
      <section className="panel divide-y divide-line/80 overflow-hidden">
        <div className="border-b border-line bg-paper-sunken/40 px-4 py-2.5 text-xs font-medium text-ink-2">按试卷归档（{groups.length}）</div>
        {groups.map(group => {
          const selected = group.examId === activeGroup?.examId
          const stats = groupStats(group.items)
          const exam = examMap.get(group.examId)
          return <button key={group.examId} onClick={() => { setSelectedId(group.examId); setStatusFilter('all') }} className={`w-full border-l-2 px-4 py-3.5 text-left transition-colors ${selected ? 'border-dai bg-dai-wash/70' : 'border-transparent hover:bg-paper-sunken/40'}`}>
            <div className="flex items-start justify-between gap-2">
              <h3 className={`min-w-0 flex-1 text-[13px] font-semibold leading-5 ${selected ? 'text-cinnabar' : 'text-ink'}`}>{group.examName}</h3>
              {stats.reviewing > 0 && <span className="shrink-0 rounded-md bg-rattan-wash px-1.5 py-0.5 text-[10px] font-medium text-rattan">{stats.reviewing} 待复核</span>}
            </div>
            <p className="mt-1.5 text-[11px] text-ink-2">满分 {group.totalScore}{exam ? ` · ${exam.questionCount} 题` : ''} · 已交 {stats.count} 份</p>
            <p className="mt-0.5 text-[11px] text-ink-3">平均得分率 <span className="tnum">{stats.average.toFixed(1)}%</span> · 最近 {formatDate(stats.latest)}</p>
          </button>
        })}
      </section>

      {activeGroup && <section className="panel overflow-hidden">
        {(() => {
          const stats = groupStats(activeGroup.items)
          return <div className="flex flex-col justify-between gap-3 border-b border-line p-4 lg:flex-row lg:items-center">
            <div>
              <h2 className="text-sm font-semibold text-ink">{activeGroup.examName}</h2>
              <p className="mt-0.5 text-xs text-ink-2">满分 {activeGroup.totalScore} 分 · 平均得分率 <span className="tnum">{stats.average.toFixed(1)}%</span></p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-md border border-line bg-paper-sunken/60 p-0.5">
                {([['all', '全部', activeGroup.items.length], ['reviewing', '待复核', stats.reviewing], ['completed', '已发布', activeGroup.items.length - stats.reviewing]] as const).map(([value, label, count]) =>
                  <button key={value} onClick={() => setStatusFilter(value)} className={`rounded-[5px] px-2.5 py-1 text-xs font-medium transition-colors ${statusFilter === value ? 'bg-paper-raised text-ink shadow-sm' : 'text-ink-2 hover:text-ink'}`}>
                    {label}<span className="tnum ml-1 text-[11px] text-ink-3">{count}</span>
                  </button>)}
              </div>
              <button onClick={() => exportCsv(activeGroup.items, activeGroup.examName)} className="flex h-8 items-center gap-1.5 rounded-md border border-line-strong bg-paper-raised px-3 text-xs font-medium text-ink transition-colors hover:bg-paper-sunken/50"><ArrowDownToLine size={13} />导出 CSV</button>
            </div>
          </div>
        })()}
        {(() => {
          const filtered = statusFilter === 'all' ? activeGroup.items : activeGroup.items.filter(s => s.status === statusFilter)
          return table(filtered, false)
        })()}
      </section>}
    </div>}
  </div>
}
