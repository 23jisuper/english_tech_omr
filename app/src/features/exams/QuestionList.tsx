import { Plus, Trash2 } from 'lucide-react'
import Button from '@/components/ui/ActionButton'
import { inputClassName } from '@/components/ui/FormField'
import { emptyQuestion, questionTypeNames, sectionForType, type DraftQuestion } from './examTemplate'
import type { QuestionType } from '@/types'

export default function QuestionList({ questions, onChange }: { questions: DraftQuestion[]; onChange: (questions: DraftQuestion[]) => void }) {
  const update = (index: number, data: Partial<DraftQuestion>) => onChange(questions.map((question, itemIndex) => itemIndex === index ? { ...question, ...data } : question))
  return (
    <div>
      <div className="mb-4 flex items-center justify-between"><div><h3 className="text-sm font-semibold">结构化题目列表</h3><p className="mt-1 text-xs text-slate-400">适合调整题型、分值或添加模板之外的题目</p></div><Button type="button" size="sm" variant="secondary" icon={<Plus size={14} />} onClick={() => onChange([...questions, emptyQuestion(Math.max(0, ...questions.map(question => question.number)) + 1)])}>添加题目</Button></div>
      <div className="space-y-2">
        {questions.map((question, index) => <div key={`${question.number}-${index}`} className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 md:grid-cols-[64px_1fr_112px_76px_1fr_36px] md:items-end">
          <label className="text-[10px] text-slate-400">题号<input aria-label="题号" type="number" min={1} value={question.number} onChange={event => update(index, { number: Number(event.target.value) })} className={`${inputClassName} mt-1 h-9 px-2 text-xs`} /></label>
          <label className="text-[10px] text-slate-400">所属部分<input aria-label="所属部分" value={question.section} readOnly className={`${inputClassName} mt-1 h-9 cursor-default bg-slate-100 px-2 text-xs text-slate-500`} /></label>
          <label className="text-[10px] text-slate-400">题型<select aria-label="题型" value={question.type} onChange={event => { const type = event.target.value as QuestionType; update(index, { type, section: sectionForType(type) }) }} className={`${inputClassName} mt-1 h-9 px-2 text-xs`}>{Object.entries(questionTypeNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="text-[10px] text-slate-400">分值<input aria-label="分值" type="number" min={0.5} step={0.5} value={question.score} onChange={event => update(index, { score: Number(event.target.value) })} className={`${inputClassName} mt-1 h-9 px-2 text-xs`} /></label>
          <label className="col-span-2 text-[10px] text-slate-400 md:col-span-1">{question.type === 'essay' ? '参考答案（选填）' : '标准答案'}<input aria-label="标准答案" value={question.correctAnswer} onChange={event => update(index, { correctAnswer: event.target.value })} className={`${inputClassName} mt-1 h-9 px-2 text-xs`} /></label>
          <button type="button" aria-label={`删除第 ${question.number} 题`} onClick={() => onChange(questions.filter((_, itemIndex) => itemIndex !== index))} className="col-span-2 flex h-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-500 md:col-span-1"><Trash2 size={15} /></button>
          {question.type === 'fill' && <label className="col-span-2 text-[10px] text-slate-400 md:col-span-6">等价答案（用逗号分隔）<input aria-label="等价答案" value={question.alternatives} onChange={event => update(index, { alternatives: event.target.value })} className={`${inputClassName} mt-1 h-9 text-xs`} placeholder="例如：significant, of importance" /></label>}
        </div>)}
      </div>
    </div>
  )
}
