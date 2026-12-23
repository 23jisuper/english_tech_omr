import { useMemo } from 'react'
import { Check, FileText, RotateCcw } from 'lucide-react'
import type { SheetQuestionMap } from '@/types'
import type { DraftQuestion } from './examTemplate'

const CHUNK_SIZE = 20

type Props = {
  examName: string
  template: SheetQuestionMap
  questions: DraftQuestion[]
  activeNumber: number
  onActivate: (number: number) => void
  onAnswer: (number: number, answer: string) => void
  onReset: () => void
}

export default function TemplateAnswerSheet({ examName, template, questions, activeNumber, onActivate, onAnswer, onReset }: Props) {
  const questionMap = useMemo(() => new Map(questions.map(question => [question.number, question])), [questions])
  const answered = template.questions.filter(item => questionMap.get(item.number)?.correctAnswer.trim()).length
  const chunks = useMemo(() => {
    const result: SheetQuestionMap['questions'][] = []
    for (let index = 0; index < template.questions.length; index += CHUNK_SIZE) {
      result.push(template.questions.slice(index, index + CHUNK_SIZE))
    }
    return result
  }, [template.questions])

  const toggle = (number: number, option: string) => {
    const question = questionMap.get(number)
    const current = question?.correctAnswer || ''
    if (question?.type !== 'multiple') {
      onAnswer(number, current === option ? '' : option)
      return
    }
    const letters = new Set(current.split('').filter(Boolean))
    if (letters.has(option)) letters.delete(option)
    else letters.add(option)
    onAnswer(number, [...letters].sort().join(''))
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-ink-2">
          <span className="rounded-md bg-dai-wash px-2 py-1 font-medium text-dai">{template.name}</span>
          <span className="text-ink-3">该答题卡共 {template.questions.length} 道选择题</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-ink-3">已录入 <b className="font-semibold text-ink">{answered}</b> / {template.questions.length}</span>
          <button type="button" onClick={onReset} className="flex items-center gap-1.5 text-xs text-ink-3 transition-colors hover:text-cinnabar"><RotateCcw size={13} />清空答案</button>
        </div>
      </div>

      <div className="rounded-sm border border-line-strong bg-paper-raised p-4 sm:p-6">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div className="flex items-center gap-2 text-ink-3"><FileText size={16} /><span className="hidden text-[10px] tracking-wider sm:inline">ANSWER SHEET</span></div>
          <div className="text-center">
            <h3 className="font-serif text-base font-semibold tracking-[3px]">选择题标准答案</h3>
            <p className="mt-0.5 max-w-52 truncate text-[10px] text-ink-3">{examName || '未命名试卷'}</p>
          </div>
          <span className="tnum font-mono text-[10px] text-ink-3">{answered}/{template.questions.length}</span>
        </div>

        <div className="mt-4 space-y-4">
          {chunks.map((chunk, chunkIndex) => (
            <section key={chunkIndex} className="rounded-md border border-line p-3">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[10px] font-medium tracking-wider text-ink-3">
                  第 {chunk[0]?.number}–{chunk[chunk.length - 1]?.number} 题
                </span>
                <span className="text-[10px] text-ink-3">选项数依模板而定</span>
              </div>
              <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2 xl:grid-cols-4">
                {chunk.map(item => {
                  const question = questionMap.get(item.number)
                  const current = question?.correctAnswer || ''
                  const active = activeNumber === item.number
                  return (
                    <div key={item.number} className={`flex h-9 items-center gap-1.5 rounded-md px-1.5 transition ${active ? 'bg-paper-sunken/60 ring-1 ring-line-strong' : 'hover:bg-paper-sunken/35'}`}>
                      <button type="button" onClick={() => onActivate(item.number)} className="w-7 shrink-0 text-left font-mono text-[11px] font-medium text-ink-2">{item.number}</button>
                      <div className="flex gap-1">
                        {item.options.map(option => {
                          const selected = current.includes(option)
                          return (
                            <button
                              key={option}
                              type="button"
                              aria-label={`第 ${item.number} 题 ${option}`}
                              aria-pressed={selected}
                              onClick={() => { onActivate(item.number); toggle(item.number, option) }}
                              className={`flex h-6 w-6 items-center justify-center rounded-md border text-[10px] font-medium transition ${selected ? 'border-dai bg-dai text-paper-raised' : 'border-line bg-paper-raised text-ink-2 hover:border-line-strong hover:text-ink'}`}
                            >
                              {selected ? <Check size={12} strokeWidth={2.5} /> : option}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[9px] tracking-wide text-ink-3">
          <span>题号与选项由答题卡模板自动生成</span>
          <span>共 {template.questions.length} 题</span>
        </div>
      </div>
    </div>
  )
}
