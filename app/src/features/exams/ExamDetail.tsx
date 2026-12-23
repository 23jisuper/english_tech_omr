import { useEffect, useState } from 'react'
import { Pencil, ScanLine, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import type { Exam } from '@/types'
import Button from '@/components/ui/ActionButton'
import { questionTypeNames } from './examTemplate'

export default function ExamDetail({ detail, onEdit, onDelete }: { detail: Exam | null; onEdit: () => void; onDelete: () => void }) {
  const [sheetName, setSheetName] = useState('')
  const sheetId = detail?.sheetId || ''
  useEffect(() => {
    if (!sheetId) { setSheetName(''); return }
    let alive = true
    api.sheetQuestions(sheetId)
      .then(map => { if (alive) setSheetName(map.name) })
      .catch(() => { if (alive) setSheetName('') })
    return () => { alive = false }
  }, [sheetId])

  if (!detail) return <section className="panel flex h-80 items-center justify-center text-[13px] text-ink-3">从左侧选择一套试卷查看题目与答案</section>
  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-col justify-between gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">{detail.name}</h2>
          <p className="mt-1 text-xs text-ink-2">{detail.description || '暂无试卷说明'}</p>
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-3">
            <ScanLine size={12} />
            {sheetId ? `答题卡模板：${sheetName || '读取中…'}` : '未绑定答题卡模板（按通用版式识别）'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="tnum mr-1 text-xs text-ink-2">满分 {detail.questions.reduce((sum, question) => sum + question.score, 0)} 分</span>
          <Button onClick={onEdit} variant="secondary" size="sm" icon={<Pencil size={12} />}>编辑</Button>
          <Button onClick={onDelete} variant="danger" size="sm" icon={<Trash2 size={12} />}>删除</Button>
        </div>
      </div>
      <div className="max-h-[600px] overflow-auto">
        <table className="w-full min-w-[620px] text-left">
          <thead className="sticky top-0 z-10"><tr className="border-b border-line bg-paper-sunken/40 text-[11px] text-ink-2">{['题号', '所属部分', '题型', '分值', '标准答案', '等价答案'].map(header => <th key={header} className="px-5 py-2.5 font-medium">{header}</th>)}</tr></thead>
          <tbody className="divide-y divide-line/80">
            {detail.questions.map(question => (
              <tr key={question.id} className="text-xs hover:bg-paper-sunken/40">
                <td className="tnum px-5 py-2.5 font-mono font-medium text-ink">{question.number}</td>
                <td className="px-5 py-2.5 text-ink-2">{question.section}</td>
                <td className="px-5 py-2.5 text-ink-2">{questionTypeNames[question.type]}</td>
                <td className="tnum px-5 py-2.5 font-medium">{question.score}</td>
                <td className="max-w-52 truncate px-5 py-2.5 font-medium text-ink">{question.correctAnswer || '按评分细则'}</td>
                <td className="max-w-44 truncate px-5 py-2.5 text-ink-2">{question.alternatives.join('、') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-t border-line bg-paper-sunken/40 px-5 py-4">
        <p className="text-xs font-semibold text-ink-2">作文评分细则</p>
        <p className="mt-1.5 whitespace-pre-wrap text-xs leading-5 text-ink-2">{detail.rubric || '暂未设置，将使用通用评分标准。'}</p>
      </div>
    </section>
  )
}
