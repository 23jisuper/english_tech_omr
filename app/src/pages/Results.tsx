import { useEffect, useMemo, useState } from 'react'
import { ArrowDownToLine, ArrowRight, ClipboardList, Search, Trash2 } from 'lucide-react'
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
  // 外部（工作台/上传完成）要求打开某份批改记录时，切换到详情视图
  useEffect(() => { if (focusRequest) setFocusId(focusRequest) }, [focusRequest])
  const searching = query.trim().length > 0
  const examMap = useMemo(() => new Map(exams.map(exam => [exam.id, exam])), [exams])

  // 按试卷分组，最近有批改的试卷排在前面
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

  const average = submissions.length ? submissions.reduce((sum, s) => sum + rate(s), 0) / submissions.length : 0
  const highest = submissions.length ? Math.max(...submissions.map(rate)) : 0
  const stats = [
    { label: '累计批改', value: submissions.length, suffix: '人次' },
    { label: '最高得分率', value: highest.toFixed(1), suffix: '%' },
    { label: '平均得分率', value: average.toFixed(1), suffix: '%' },
  ]

  const groupStats = (items: SubmissionSummary[]) => ({
    count: items.length,
    average: items.reduce((sum, s) => sum + rate(s), 0) / items.length,
    reviewing: items.filter(s => s.status !== 'completed').length,
    latest: items.reduce((a, b) => b.createdAt > a.createdAt ? b : a).createdAt,
  })

  // 导出 CSV 是每套试卷的功能：只导出该卷学生的成绩
  const exportCsv = (items: SubmissionSummary[], examName: string) => {
    const header = ['学生姓名', '得分', '满分', '得分率', '状态', '批改时间']
    const body = items.map(s => [
      s.studentName, s.score, s.totalScore,
      `${rate(s).toFixed(1)}%`,
      s.status === 'completed' ? '已发布' : '复核中',
      formatDate(s.createdAt),
    ])
    const csv = '﻿' + [header, ...body].map(row => row.map(cell => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = `成绩-${examName}.csv`; a.click(); URL.revokeObjectURL(url)
  }

  const remove = async (s: SubmissionSummary) => {
    if (!window.confirm(`确定删除 ${s.studentName} 在「${s.examName}」中的批改记录吗？答题卡图片与逐题结果将一并删除，无法恢复。`)) return
    setDeletingId(s.id)
    try {
      await api.deleteSubmission(s.id)
      if (focusId === s.id) setFocusId(null)
      await onChanged()
    } finally { setDeletingId(null) }
  }

  const table = (items: SubmissionSummary[], showExam: boolean) => <div className="overflow-x-auto">
    <table className={`w-full ${showExam ? 'min-w-[760px]' : 'min-w-[640px]'} text-left`}>
      <thead><tr className="bg-slate-50/60 text-[11px] text-slate-400">{['学生', ...(showExam ? ['试卷'] : []), '成绩', '得分率', '状态', '批改时间', ''].map(h => <th key={h} className="px-5 py-3 font-medium">{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-slate-100">
        {items.map(s => {
          const percent = rate(s)
          return <tr key={s.id} className="text-xs transition hover:bg-slate-50/60">
            <td className="px-5 py-3.5"><div className="flex items-center gap-2.5"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 font-semibold text-slate-600">{s.studentName[0]}</span><span className="font-semibold text-slate-800">{s.studentName}</span></div></td>
            {showExam && <td className="max-w-56 truncate px-5 py-3.5 text-slate-500">{s.examName}</td>}
            <td className="px-5 py-3.5"><b className="text-sm">{s.score}</b><span className="text-slate-400"> / {s.totalScore}</span></td>
            <td className="px-5 py-3.5"><div className="flex items-center gap-2"><div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#b2556e]" style={{ width: `${percent}%` }} /></div><span>{percent.toFixed(1)}%</span></div></td>
            <td className="px-5 py-3.5"><span className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${s.status === 'completed' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}`}>{s.status === 'completed' ? '已发布' : `${s.reviewCount} 题待复核`}</span></td>
            <td className="px-5 py-3.5 text-slate-400">{formatDate(s.createdAt)}</td>
            <td className="px-5 py-3.5"><div className="flex items-center gap-2">
              <button onClick={() => setFocusId(s.id)} aria-label={`查看 ${s.studentName} 的成绩`} className="text-[#b2556e] hover:opacity-70"><ArrowRight size={16} /></button>
              <button onClick={() => void remove(s)} disabled={deletingId === s.id} aria-label={`删除 ${s.studentName} 的成绩`} title="删除该记录" className="text-slate-300 transition hover:text-rose-500 disabled:opacity-40"><Trash2 size={15} /></button>
            </div></td>
          </tr>
        })}
      </tbody>
    </table>
    {!items.length && <div className="py-16 text-center text-sm text-slate-400">{searching ? '没有匹配的成绩记录' : statusFilter !== 'all' ? '该状态下暂无成绩记录' : '该试卷暂无成绩记录'}</div>}
  </div>

  if (focusId) return <SubmissionReview submissions={submissions} focusId={focusId} onBack={() => setFocusId(null)} onChanged={onChanged} />

  return <div className="space-y-6 pb-20 lg:pb-0">
    <div className="flex items-end justify-between gap-4">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">成绩中心</h1>
      <label className="flex h-9 items-center gap-2 rounded-full bg-white px-3.5 ring-1 ring-slate-900/[0.08] focus-within:ring-slate-300 sm:w-56"><Search size={14} className="text-slate-400" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索学生或试卷" className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400" /></label>
    </div>

    <div className="grid gap-4 sm:grid-cols-3">
      {stats.map(item => <div key={item.label} className="rounded-2xl bg-white p-5 ring-1 ring-slate-900/[0.04]"><p className="text-2xl font-semibold tracking-tight text-slate-950">{item.value}<span className="ml-1 text-xs font-normal text-slate-400">{item.suffix}</span></p><p className="mt-1 text-xs text-slate-400">{item.label}</p></div>)}
    </div>

    {searching ? <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-900/[0.04]">
      <div className="border-b border-slate-100 p-4"><h2 className="px-1 text-sm font-semibold">搜索结果 · {scope.length} 条</h2></div>
      {table(scope, true)}
    </section> : !groups.length ? <section className="rounded-2xl bg-white py-16 text-center text-sm text-slate-400 ring-1 ring-slate-900/[0.04]">暂无成绩记录</section> : <div className="grid items-start gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
      <section className="space-y-3">
        {groups.map(group => {
          const selected = group.examId === activeGroup?.examId
          const stats = groupStats(group.items)
          const exam = examMap.get(group.examId)
          return <button key={group.examId} onClick={() => setSelectedId(group.examId)} className={`w-full rounded-2xl border p-4 text-left transition ${selected ? 'border-slate-300 bg-white shadow-sm ring-2 ring-slate-100' : 'border-slate-200/70 bg-white hover:border-slate-300'}`}>
            <div className="flex items-start gap-3">
              <div className={`rounded-xl p-2.5 ${selected ? 'bg-slate-900 text-white' : 'bg-slate-50 text-slate-500'}`}><ClipboardList size={18} /></div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold leading-5 line-clamp-2">{group.examName}</h3>
                <p className="mt-1 text-[10px] text-slate-400">满分 {group.totalScore} 分{exam ? ` · ${exam.questionCount} 题` : ''}{exam?.description ? ` · ${exam.description}` : ''}</p>
                <p className="mt-0.5 text-[10px] text-slate-400">{stats.count} 人次 · 平均得分率 {stats.average.toFixed(1)}% · 最近 {formatDate(stats.latest)}</p>
              </div>
              {stats.reviewing > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-600">{stats.reviewing} 待复核</span>}
            </div>
          </button>
        })}
      </section>

      {activeGroup && <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-900/[0.04]">
        {(() => {
          const stats = groupStats(activeGroup.items)
          return <div className="flex flex-col justify-between gap-2 border-b border-slate-100 p-4 lg:flex-row lg:items-center">
            <div className="px-1">
              <h2 className="text-sm font-semibold">{activeGroup.examName}</h2>
              <p className="mt-0.5 text-[10px] text-slate-400">满分 {activeGroup.totalScore} 分 · {stats.count} 人次 · 平均得分率 {stats.average.toFixed(1)}%{stats.reviewing ? ` · ${stats.reviewing} 份待复核` : ''}</p>
            </div>
            <div className="flex items-center gap-2 px-1">
              <div className="flex rounded-full bg-slate-50 p-1">
                {([['all', '全部', activeGroup.items.length], ['reviewing', '待复核', stats.reviewing], ['completed', '已发布', activeGroup.items.length - stats.reviewing]] as const).map(([value, label, count]) =>
                  <button key={value} onClick={() => setStatusFilter(value)} className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${statusFilter === value ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/[0.06]' : 'text-slate-500 hover:text-slate-800'}`}>
                    {label}<span className={`ml-1 ${statusFilter === value ? 'text-slate-400' : 'text-slate-300'}`}>{count}</span>
                  </button>)}
              </div>
              <button onClick={() => exportCsv(activeGroup.items, activeGroup.examName)} className="flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-900/[0.08] transition hover:bg-slate-50"><ArrowDownToLine size={14} />导出本卷 CSV</button>
            </div>
          </div>
        })()}
        {(() => {
          // 状态筛选在试卷面板标题栏内：只作用于当前试卷的学生列表
          const filtered = statusFilter === 'all' ? activeGroup.items : activeGroup.items.filter(s => s.status === statusFilter)
          return table(filtered, false)
        })()}
      </section>}
    </div>}
  </div>
}
