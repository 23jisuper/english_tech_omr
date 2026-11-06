import { useMemo, useState } from 'react'
import { Check, FileText, RotateCcw } from 'lucide-react'
import { CHOICE_GROUPS, FILL_GROUPS, type DraftQuestion } from './examTemplate'

type AnswerSheetProps = {
  examName: string
  questions: DraftQuestion[]
  activeNumber: number
  onActivate: (number: number) => void
  onAnswer: (number: number, answer: string) => void
  onReset: () => void
}

const fourOptions = ['A', 'B', 'C', 'D']
const sevenOptions = ['A', 'B', 'C', 'D', 'E', 'F', 'G']

function ChoiceQuestion({ question, options, active, onActivate, onAnswer }: { question?: DraftQuestion; options: string[]; active: boolean; onActivate: () => void; onAnswer: (answer: string) => void }) {
  if (!question) return null
  return (
    <div className={`flex h-9 items-center gap-1.5 rounded-lg px-1.5 transition ${active ? 'bg-slate-100 ring-1 ring-slate-300' : 'hover:bg-slate-50'}`}>
      <button type="button" onClick={onActivate} className="w-6 shrink-0 text-left font-mono text-[11px] font-medium text-slate-500">{question.number}</button>
      <div className="flex gap-1">
        {options.map(option => {
          const selected = question.correctAnswer === option
          return <button key={option} type="button" aria-label={`第 ${question.number} 题 ${option}`} aria-pressed={selected} onClick={() => { onActivate(); onAnswer(selected ? '' : option) }} className={`flex h-6 w-6 items-center justify-center rounded-md border text-[10px] font-medium transition ${selected ? 'border-slate-900 bg-slate-900 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-400 hover:text-slate-900'}`}>{selected ? <Check size={12} strokeWidth={2.5} /> : option}</button>
        })}
      </div>
    </div>
  )
}

function FillInput({ question, active, onActivate, onAnswer, compact = false }: { question?: DraftQuestion; active: boolean; onActivate: () => void; onAnswer: (answer: string) => void; compact?: boolean }) {
  if (!question) return null
  return (
    <label className={`flex items-end gap-2 rounded-lg px-2 py-1.5 transition ${active ? 'bg-slate-100' : 'hover:bg-slate-50'}`}>
      <span className="mb-2 font-mono text-[11px] font-medium text-slate-500">{question.number}</span>
      <input value={question.correctAnswer} onFocus={onActivate} onChange={event => onAnswer(event.target.value)} placeholder="输入答案" className={`w-full min-w-0 border-0 border-b bg-transparent px-1 pb-1.5 text-xs text-slate-800 outline-none transition placeholder:text-slate-300 focus:border-slate-700 ${compact ? 'h-7' : 'h-8'} ${active ? 'border-slate-500' : 'border-slate-300'}`} />
    </label>
  )
}

export default function AnswerSheet({ examName, questions, activeNumber, onActivate, onAnswer, onReset }: AnswerSheetProps) {
  const [page, setPage] = useState<1 | 2>(1)
  const questionMap = useMemo(() => new Map(questions.map(question => [question.number, question])), [questions])
  const answered = questions.filter(question => question.type !== 'essay' && question.correctAnswer.trim()).length
  const required = questions.filter(question => question.type !== 'essay').length
  const choiceScore = questions.filter(question => question.type === 'single' || question.type === 'multiple').reduce((sum, question) => sum + question.score, 0)
  const fillScore = questions.filter(question => question.type === 'fill').reduce((sum, question) => sum + question.score, 0)
  const essay = questionMap.get(83)

  const choiceProps = (number: number) => ({ question: questionMap.get(number), active: activeNumber === number, onActivate: () => onActivate(number), onAnswer: (answer: string) => onAnswer(number, answer) })
  const fillProps = (number: number) => ({ question: questionMap.get(number), active: activeNumber === number, onActivate: () => onActivate(number), onAnswer: (answer: string) => onAnswer(number, answer) })

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-xl bg-slate-100 p-1">
          {([1, 2] as const).map(value => <button key={value} type="button" onClick={() => setPage(value)} className={`rounded-lg px-4 py-2 text-xs font-medium transition ${page === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400 hover:text-slate-700'}`}>第 {value} 页<span className="ml-1.5 hidden text-[10px] font-normal sm:inline">{value === 1 ? '选择与填空' : '填空与写作'}</span></button>)}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-400">已录入 <b className="font-semibold text-slate-700">{answered}</b> / {required}</span>
          <button type="button" onClick={onReset} className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-rose-500"><RotateCcw size={13} />清空答案</button>
        </div>
      </div>

      <div className="mx-auto max-w-[1080px] rounded-sm border border-slate-300 bg-white p-4 text-slate-900 shadow-[0_12px_40px_rgba(15,23,42,0.08)] sm:p-6 lg:p-8">
        <div className="border-[1.5px] border-slate-700 p-4 sm:p-6">
          <div className="flex items-center justify-between border-b border-slate-300 pb-4">
            <div className="flex items-center gap-2 text-slate-400"><FileText size={17} /><span className="hidden text-[10px] tracking-wider sm:inline">STANDARD ANSWER SHEET</span></div>
            <div className="text-center"><h3 className="text-lg font-semibold tracking-[4px]">英语答题卡</h3><p className="mt-1 max-w-52 truncate text-[10px] font-normal tracking-normal text-slate-400">{examName || '未命名试卷'} · 标准答案录入</p></div>
            <span className="font-mono text-[10px] text-slate-400">0{page} / 02</span>
          </div>

          {page === 1 ? <div>
            <section className="mt-5 rounded-lg border border-slate-400 p-3 sm:p-4">
              <div className="mb-4 flex items-center justify-between"><h4 className="text-xs font-semibold tracking-wider">一、选择题</h4><span className="text-[10px] text-slate-400">单选题（{choiceScore} 分）</span></div>
              <div className="space-y-5">
                {CHOICE_GROUPS.map((group, index) => <div key={index} className={`grid gap-x-2 gap-y-1.5 ${group.columns === 4 ? 'sm:grid-cols-2 xl:grid-cols-4' : group.columns === 3 ? 'sm:grid-cols-2 xl:grid-cols-3' : group.columns === 2 ? 'sm:grid-cols-2' : ''}`}>
                  {group.rows.map((row, rowIndex) => <div key={rowIndex} className="space-y-1">{row.map(number => <ChoiceQuestion key={number} {...choiceProps(number)} options={group.sevenOptions && number !== 72 ? sevenOptions : fourOptions} />)}</div>)}
                </div>)}
              </div>
            </section>
            <section className="mt-4 rounded-lg border border-slate-400 p-3 sm:p-4">
              <div className="mb-3 flex items-center justify-between"><h4 className="text-xs font-semibold tracking-wider">二、填空题</h4><span className="text-[10px] text-slate-400">本部分共 {fillScore} 分</span></div>
              <div className="space-y-4">
                {[...FILL_GROUPS.first, ...FILL_GROUPS.second].map((row, index) => <div key={index} className={`grid gap-3 ${row.length >= 4 ? 'sm:grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-3'}`}>{row.map(number => <FillInput key={number} {...fillProps(number)} />)}</div>)}
              </div>
            </section>
          </div> : <div>
            <div className="mt-5 flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-[11px] text-slate-500"><span>请在各题的答题区内作答，超出边框的答案无效</span><span className="font-mono text-slate-400">PAGE 02</span></div>
            <section className="mt-4 rounded-lg border border-slate-400 p-4"><h4 className="mb-4 text-xs font-semibold tracking-wider">二、填空题（续）</h4><div className="grid gap-4 sm:grid-cols-3">{FILL_GROUPS.last.map(number => <FillInput key={number} {...fillProps(number)} compact />)}</div></section>
            <section className="mt-4 rounded-lg border border-slate-400 p-4">
              <div className="mb-4 flex items-center justify-between"><h4 className="text-xs font-semibold tracking-wider">三、书面表达（{essay?.score ?? 15} 分）</h4><span className="text-[10px] text-slate-400">选填：范文或参考要点</span></div>
              <textarea value={essay?.correctAnswer || ''} onFocus={() => onActivate(83)} onChange={event => onAnswer(83, event.target.value)} rows={14} placeholder="在此输入参考范文、写作要点，或留空后由 AI 按评分细则评分…" className="w-full resize-none bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_31px,#e2e8f0_32px)] px-2 text-xs leading-8 text-slate-700 outline-none placeholder:text-slate-300" />
            </section>
          </div>}
          <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-3 text-[9px] tracking-wide text-slate-400"><span>英语智评 · 标准答题卡模板</span><span>第 {page} 页，共 2 页</span></div>
        </div>
      </div>
    </div>
  )
}
