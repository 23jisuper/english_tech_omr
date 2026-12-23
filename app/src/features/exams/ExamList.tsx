import { formatDate } from '@/lib/api'
import type { ExamSummary } from '@/types'

export default function ExamList({ exams, selectedId, onSelect }: { exams: ExamSummary[]; selectedId: string; onSelect: (id: string) => void }) {
  return (
    <section className="panel divide-y divide-line/80 overflow-hidden">
      <div className="border-b border-line bg-paper-sunken/40 px-4 py-2.5 text-xs font-medium text-ink-2">试卷列表（<span className="tnum">{exams.length}</span>）</div>
      {exams.map(exam => {
        const selected = selectedId === exam.id
        return (
          <button key={exam.id} onClick={() => onSelect(exam.id)} className={`w-full border-l-2 px-4 py-3.5 text-left transition-colors ${selected ? 'border-dai bg-dai-wash/70' : 'border-transparent hover:bg-paper-sunken/40'}`}>
            <h3 className={`truncate text-[13px] font-semibold ${selected ? 'text-cinnabar' : 'text-ink'}`}>{exam.name}</h3>
            <p className="mt-1 line-clamp-1 text-xs text-ink-2">{exam.description || '暂无试卷说明'}</p>
            <div className="tnum mt-2 flex items-center gap-2 text-[11px] text-ink-3">
              <span>{exam.questionCount} 题</span><span>·</span><span>满分 {exam.totalScore}</span><span>·</span><span>{formatDate(exam.createdAt)}</span>
            </div>
          </button>
        )
      })}
      {!exams.length && <div className="py-14 text-center"><p className="text-[13px] text-ink-2">暂无试卷</p><p className="mt-1 text-xs text-ink-3">点击右上角「创建试卷」新建第一份试卷</p></div>}
    </section>
  )
}
