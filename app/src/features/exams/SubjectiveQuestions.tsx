import { Plus, Trash2 } from 'lucide-react'
import { inputClassName } from '@/components/ui/FormField'
import { sectionForType, type DraftQuestion } from './examTemplate'

type Props = {
  questions: DraftQuestion[]
  onChange: (questions: DraftQuestion[]) => void
  activeNumber: number
  onActivate: (number: number) => void
  bare?: boolean
}

export default function SubjectiveQuestions({ questions, onChange, activeNumber, onActivate, bare = false }: Props) {
  const subjective = questions.filter(question => question.type === 'fill' || question.type === 'essay')
  const update = (number: number, data: Partial<DraftQuestion>) =>
    onChange(questions.map(question => question.number === number ? { ...question, ...data } : question))
  const remove = (number: number) => onChange(questions.filter(question => question.number !== number))
  const add = (type: 'fill' | 'essay') => {
    const taken = new Set(questions.map(question => question.number))
    let number = Math.max(0, ...questions.map(question => question.number)) + 1
    while (taken.has(number)) number += 1
    onChange([...questions, {
      number,
      section: sectionForType(type),
      type,
      score: type === 'essay' ? 15 : 1,
      correctAnswer: '',
      alternatives: '',
    }].sort((a, b) => a.number - b.number))
  }

  return (
    <section className={bare ? '' : 'rounded-md border border-line bg-paper-raised'}>
      <div className={bare ? 'flex flex-wrap items-center justify-between gap-2 pb-2' : 'flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3'}>
        {bare
          ? <span className="text-[11px] text-ink-3">题号与分值为手动登记</span>
          : <div>
              <h3 className="text-sm font-semibold text-ink">主观题</h3>
              <p className="mt-0.5 text-[11px] text-ink-3">填空与作文在答题卡上没有选项气泡，需在此手动登记题号与分值</p>
            </div>}
        <div className="flex gap-2">
          <button type="button" onClick={() => add('fill')} className="inline-flex h-7 items-center gap-1 rounded-md border border-line-strong bg-paper-raised px-2.5 text-[11px] text-ink-2 transition-colors hover:border-ink-3 hover:text-ink"><Plus size={12} />填空</button>
          <button type="button" onClick={() => add('essay')} className="inline-flex h-7 items-center gap-1 rounded-md border border-line-strong bg-paper-raised px-2.5 text-[11px] text-ink-2 transition-colors hover:border-ink-3 hover:text-ink"><Plus size={12} />作文</button>
        </div>
      </div>

      {subjective.length === 0
        ? <p className="rounded-md border border-dashed border-line px-4 py-5 text-center text-xs text-ink-3">暂无主观题，点击上方「填空」或「作文」添加</p>
        : <div className="divide-y divide-line rounded-md border border-line bg-paper-raised">
          {subjective.map(question => (
            <div key={question.number} className={`px-4 py-3 transition-colors ${activeNumber === question.number ? 'bg-paper-sunken/40' : ''}`} onFocus={() => onActivate(question.number)}>
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-[10px] text-ink-3">题号
                  <input aria-label="题号" type="number" min={1} value={question.number} onChange={event => update(question.number, { number: Number(event.target.value) })} className={`${inputClassName} mt-1 h-8 w-16 px-2 text-xs`} />
                </label>
                <label className="text-[10px] text-ink-3">分值
                  <input aria-label="分值" type="number" min={0.5} step={0.5} value={question.score} onChange={event => update(question.number, { score: Number(event.target.value) })} className={`${inputClassName} mt-1 h-8 w-20 px-2 text-xs`} />
                </label>
                <span className="mb-1.5 rounded bg-paper-sunken/70 px-2 py-0.5 text-[10px] text-ink-2">{question.type === 'essay' ? '作文' : '填空'}</span>
                {question.type === 'fill' && (
                  <label className="min-w-40 flex-1 text-[10px] text-ink-3">等价答案（逗号分隔）
                    <input aria-label="等价答案" value={question.alternatives} onChange={event => update(question.number, { alternatives: event.target.value })} className={`${inputClassName} mt-1 h-8 px-2 text-xs`} placeholder="选填" />
                  </label>
                )}
                <button type="button" aria-label={`删除第 ${question.number} 题`} onClick={() => remove(question.number)} className="mb-0.5 flex h-8 w-8 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-cinnabar-wash hover:text-cinnabar"><Trash2 size={14} /></button>
              </div>
              <label className="mt-2 block text-[10px] text-ink-3">{question.type === 'essay' ? '参考范文 / 写作要点（选填）' : '标准答案'}
                {question.type === 'essay'
                  ? <textarea aria-label="参考答案" rows={3} value={question.correctAnswer} onChange={event => update(question.number, { correctAnswer: event.target.value })} className={`${inputClassName} mt-1 h-auto py-2 text-xs leading-5`} placeholder="留空则不自动评分，由人工录入得分" />
                  : <input aria-label="标准答案" value={question.correctAnswer} onChange={event => update(question.number, { correctAnswer: event.target.value })} className={`${inputClassName} mt-1 h-8 px-2 text-xs`} placeholder="填写标准答案" />}
              </label>
            </div>
          ))}
        </div>}
    </section>
  )
}
