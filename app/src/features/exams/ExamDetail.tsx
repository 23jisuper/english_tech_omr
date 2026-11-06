import { Pencil, Trash2 } from 'lucide-react'
import type { Exam } from '@/types'
import { questionTypeNames } from './examTemplate'

export default function ExamDetail({ detail, onEdit, onDelete }: { detail: Exam | null; onEdit: () => void; onDelete: () => void }) {
  if (!detail) return <section className="flex h-80 items-center justify-center rounded-2xl bg-white text-sm text-slate-400 ring-1 ring-slate-900/[0.04]">选择左侧试卷查看详情</section>
  return (
    <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-900/[0.04]">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-6 sm:flex-row sm:items-center">
        <div><h2 className="text-lg font-semibold tracking-tight">{detail.name}</h2><p className="mt-1.5 text-xs text-slate-400">{detail.description || '暂无试卷说明'}</p></div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">满分 {detail.questions.reduce((sum, question) => sum + question.score, 0)} 分</span>
          <button onClick={onEdit} className="flex items-center gap-1.5 rounded-full bg-slate-900/[0.06] px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-900/[0.1]"><Pencil size={13} />编辑</button>
          <button onClick={onDelete} className="flex items-center gap-1.5 rounded-full bg-rose-50 px-3.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-100"><Trash2 size={13} />删除</button>
        </div>
      </div>
      <div className="max-h-[640px] overflow-auto"><table className="w-full min-w-[620px] text-left"><thead className="sticky top-0 z-10"><tr className="bg-slate-50 text-[11px] text-slate-400">{['题号', '所属部分', '题型', '分值', '标准答案', '等价答案'].map(header => <th key={header} className="px-5 py-3 font-medium">{header}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{detail.questions.map(question => <tr key={question.id} className="text-xs"><td className="px-5 py-4"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 font-semibold">{question.number}</span></td><td className="px-5 py-4 text-slate-600">{question.section}</td><td className="px-5 py-4"><span className="rounded-full bg-slate-50 px-2.5 py-1 text-[10px] text-slate-500">{questionTypeNames[question.type]}</span></td><td className="px-5 py-4 font-semibold">{question.score}</td><td className="max-w-52 truncate px-5 py-4 font-medium text-slate-800">{question.correctAnswer || '按评分细则'}</td><td className="max-w-44 truncate px-5 py-4 text-slate-400">{question.alternatives.join('、') || '—'}</td></tr>)}</tbody></table></div>
      <div className="m-5 rounded-xl bg-slate-50 p-4"><p className="text-xs font-semibold text-slate-700">作文评分细则</p><p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-slate-500">{detail.rubric || '暂未设置，将使用通用评分标准。'}</p></div>
    </section>
  )
}
