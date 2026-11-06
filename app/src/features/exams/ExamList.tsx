import { ChevronRight, FileText } from 'lucide-react'
import { formatDate } from '@/lib/api'
import type { ExamSummary } from '@/types'

export default function ExamList({ exams, selectedId, onSelect }: { exams: ExamSummary[]; selectedId: string; onSelect: (id: string) => void }) {
  return (
    <section className="space-y-3">
      {exams.map(exam => <button key={exam.id} onClick={() => onSelect(exam.id)} className={`w-full rounded-2xl border p-5 text-left transition ${selectedId === exam.id ? 'border-slate-300 bg-white shadow-sm ring-2 ring-slate-100' : 'border-slate-200/70 bg-white hover:border-slate-300'}`}>
        <div className="flex items-start gap-3"><div className={`rounded-xl p-2.5 ${selectedId === exam.id ? 'bg-slate-900 text-white' : 'bg-slate-50 text-slate-500'}`}><FileText size={20} /></div><div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold">{exam.name}</h3><p className="mt-1.5 line-clamp-1 text-[11px] text-slate-400">{exam.description || '暂无试卷说明'}</p><div className="mt-4 flex items-center gap-3 text-[10px] text-slate-400"><span>{exam.questionCount} 道题</span><span>·</span><span>满分 {exam.totalScore}</span><span>·</span><span>{formatDate(exam.createdAt)}</span></div></div><ChevronRight size={16} className="mt-3 text-slate-300" /></div>
      </button>)}
      {!exams.length && <div className="rounded-2xl border border-dashed bg-white/60 py-14 text-center"><FileText className="mx-auto mb-3 text-slate-300" size={28} /><p className="text-xs text-slate-400">暂无试卷，请先创建</p></div>}
    </section>
  )
}
