import { useMemo, useRef, useState } from 'react'
import { CheckCircle2, FileUp, LayoutList, ListOrdered, ScanLine } from 'lucide-react'
import { api } from '@/lib/api'
import type { Exam } from '@/types'
import Button from '@/components/ui/ActionButton'
import FormField, { inputClassName } from '@/components/ui/FormField'
import Modal from '@/components/ui/Modal'
import AnswerSheet from './AnswerSheet'
import QuestionList from './QuestionList'
import { createTemplateQuestions, questionTypeNames, sectionForType, type DraftQuestion } from './examTemplate'

export default function ExamBuilder({ initial, onClose, onSaved }: { initial?: Exam; onClose: () => void; onSaved: (exam: Exam) => Promise<void> }) {
  const [name, setName] = useState(initial?.name || '')
  const [description, setDescription] = useState(initial?.description || '')
  const [rubric, setRubric] = useState(initial?.rubric || '内容 30%，语言 40%，结构 20%，书写 10%。')
  const [questions, setQuestions] = useState<DraftQuestion[]>(() => initial
    ? initial.questions.map(question => ({ ...question, alternatives: question.alternatives.join(',') }))
    : createTemplateQuestions())
  const [mode, setMode] = useState<'sheet' | 'list'>('sheet')
  const [activeNumber, setActiveNumber] = useState(1)
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [batchStart, setBatchStart] = useState('1')
  const [batchEnd, setBatchEnd] = useState('82')
  const [batchScore, setBatchScore] = useState('1')
  const answerFileRef = useRef<HTMLInputElement>(null)
  const activeQuestion = questions.find(question => question.number === activeNumber) || questions[0]
  const totalScore = useMemo(() => questions.reduce((sum, question) => sum + (question.score || 0), 0), [questions])

  const updateQuestion = (number: number, data: Partial<DraftQuestion>) => setQuestions(items => items.map(question => question.number === number ? { ...question, ...data } : question))
  const updateAnswer = (number: number, answer: string) => updateQuestion(number, { correctAnswer: answer })

  const importAnswers = async (file: File) => {
    setImporting(true)
    setError('')
    setNotice('')
    try {
      const imported = await api.importAnswerKey(file)
      const answerMap = new Map(imported.answers.map(item => [item.number, item]))
      setQuestions(current => {
        const next = current.map(question => {
          const item = answerMap.get(question.number)
          if (item) return { ...question, correctAnswer: item.answer, score: item.score ?? question.score }
          if (question.type === 'essay') return { ...question, correctAnswer: imported.essayAnswer || question.correctAnswer, score: imported.essayScore ?? question.score }
          return question
        })
        const existing = new Set(next.map(question => question.number))
        const additions = imported.answers.filter(item => !existing.has(item.number)).map((item): DraftQuestion => {
          const type = /^[A-G]+$/.test(item.answer) ? 'single' : 'fill'
          return { number: item.number, section: sectionForType(type), type, score: item.score ?? 1, correctAnswer: item.answer, alternatives: '' }
        })
        return [...next, ...additions].sort((a, b) => a.number - b.number)
      })
      if (!name.trim() && imported.suggestedName) setName(imported.suggestedName)
      setNotice(`已导入 ${imported.answers.length} 题答案${imported.essayAnswer ? '和作文范文' : ''}，自动设置分值，满分 ${imported.totalScore} 分`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '答案文件解析失败')
    } finally { setImporting(false) }
  }

  const applyBatchScore = () => {
    const start = Number(batchStart)
    const end = Number(batchEnd)
    const score = Number(batchScore)
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || start > end || !Number.isFinite(score) || score <= 0) {
      setError('请填写有效的起止题号和大于 0 的分值')
      return
    }
    const targets = questions.filter(question => question.number >= start && question.number <= end)
    if (!targets.length) { setError('该题号范围内没有题目'); return }
    setQuestions(items => items.map(question => question.number >= start && question.number <= end ? { ...question, score } : question))
    setError('')
    setNotice(`已将第 ${start}–${end} 题统一设置为每题 ${score} 分，共调整 ${targets.length} 题`)
  }

  const save = async () => {
    if (!name.trim()) { setError('请先填写试卷名称'); return }
    if (questions.some(question => !question.section.trim() || question.score <= 0 || (question.type !== 'essay' && !question.correctAnswer.trim()))) {
      setError('请完善所有题目的所属部分、分值和标准答案；作文参考答案可留空')
      return
    }
    if (new Set(questions.map(question => question.number)).size !== questions.length) { setError('题号不能重复，请在题目列表中检查'); return }
    setSaving(true)
    setError('')
    const payload = {
      name: name.trim(),
      description: description.trim(),
      rubric,
      questions: questions.map(question => ({ ...question, alternatives: question.alternatives.split(/[,，]/).map(value => value.trim()).filter(Boolean) })),
    }
    try {
      const saved = initial ? await api.updateExam(initial.id, payload) : await api.createExam(payload)
      await onSaved(saved)
    } catch (reason) { setError(reason instanceof Error ? reason.message : '保存失败') } finally { setSaving(false) }
  }

  return (
    <Modal title={initial ? '编辑试卷' : '创建新试卷'} description={initial ? '修改题目会保留已有批改记录，仅删除题号会移除对应成绩' : '基于标准英语答题卡录入答案，或切换为结构化题目列表'} onClose={onClose} wide footer={
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><p className="text-xs text-slate-400">共 <b className="text-slate-700">{questions.length}</b> 题 · 满分 <b className="text-slate-700">{totalScore}</b> 分</p><div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>取消</Button><Button loading={saving} onClick={save} icon={<CheckCircle2 size={16} />}>保存试卷</Button></div></div>
    }>
      <div className="space-y-6 p-5 sm:p-7">
        <section className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-5 md:grid-cols-2">
          <FormField label="试卷名称" required><input autoFocus value={name} onChange={event => setName(event.target.value)} className={inputClassName} placeholder="例如：八年级英语期中测试" /></FormField>
          <FormField label="试卷说明"><input value={description} onChange={event => setDescription(event.target.value)} className={inputClassName} placeholder="年级、考试范围等" /></FormField>
          <FormField label="作文评分细则" className="md:col-span-2"><textarea value={rubric} onChange={event => setRubric(event.target.value)} rows={2} className={`${inputClassName} h-auto py-3 leading-6`} /></FormField>
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2"><FileUp size={17} /><h3 className="text-sm font-semibold">从答案文件自动创建</h3></div>
            <p className="mt-1.5 text-xs leading-5 text-slate-400">导入 DOCX / TXT，自动提取题号、答案、每题分值和作文范文，无需逐题录入。</p>
            <input ref={answerFileRef} type="file" accept=".docx,.txt" className="hidden" onChange={event => { const file = event.target.files?.[0]; if (file) importAnswers(file); event.target.value = '' }} />
            <Button type="button" variant="secondary" size="sm" loading={importing} onClick={() => answerFileRef.current?.click()} icon={<FileUp size={14} />} className="mt-3">导入答案并自动设分</Button>
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2"><ListOrdered size={17} /><h3 className="text-sm font-semibold">按题号范围批量设分</h3></div>
            <div className="mt-3 grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
              <label className="text-[10px] text-slate-400">起始题号<input aria-label="批量起始题号" type="number" min={1} value={batchStart} onChange={event => setBatchStart(event.target.value)} className={`${inputClassName} mt-1 h-9 px-2 text-xs`} /></label>
              <label className="text-[10px] text-slate-400">结束题号<input aria-label="批量结束题号" type="number" min={1} value={batchEnd} onChange={event => setBatchEnd(event.target.value)} className={`${inputClassName} mt-1 h-9 px-2 text-xs`} /></label>
              <label className="text-[10px] text-slate-400">每题分值<input aria-label="批量每题分值" type="number" min={0.5} step={0.5} value={batchScore} onChange={event => setBatchScore(event.target.value)} className={`${inputClassName} mt-1 h-9 px-2 text-xs`} /></label>
              <Button type="button" size="sm" onClick={applyBatchScore}>应用</Button>
            </div>
          </section>
        </div>
        {notice && <p className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-700">{notice}</p>}

        <div className="flex items-center justify-between border-b border-slate-100">
          <div className="flex gap-6">
            <button onClick={() => setMode('sheet')} className={`flex items-center gap-2 border-b-2 pb-3 text-xs font-medium transition ${mode === 'sheet' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-400 hover:text-slate-700'}`}><ScanLine size={15} />答题卡录入<span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-500">推荐</span></button>
            <button onClick={() => setMode('list')} className={`flex items-center gap-2 border-b-2 pb-3 text-xs font-medium transition ${mode === 'list' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-400 hover:text-slate-700'}`}><LayoutList size={15} />题目列表</button>
          </div>
          <span className="hidden text-[10px] text-slate-400 sm:inline">当前试卷 · {questions.length} 题 · {totalScore} 分</span>
        </div>

        {mode === 'sheet' ? <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_250px]">
          <AnswerSheet examName={name} questions={questions} activeNumber={activeNumber} onActivate={setActiveNumber} onAnswer={updateAnswer} onReset={() => setQuestions(items => items.map(question => ({ ...question, correctAnswer: '' })))} />
          {activeQuestion && <aside className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 xl:sticky xl:top-0">
            <div><p className="text-[10px] font-medium tracking-wider text-slate-400">当前题目</p><div className="mt-2 flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 font-mono text-sm text-white">{activeQuestion.number}</span><div><h3 className="text-sm font-semibold">{questionTypeNames[activeQuestion.type]}</h3><p className="mt-0.5 text-[10px] text-slate-400">在卡片中直接录入答案</p></div></div></div>
            <FormField label="所属部分" hint="由题型自动确定"><input value={activeQuestion.section} readOnly className={`${inputClassName} h-10 cursor-default bg-slate-50 text-xs text-slate-500`} /></FormField>
            <FormField label="题目分值"><div className="relative"><input type="number" min={0.5} step={0.5} value={activeQuestion.score} onChange={event => updateQuestion(activeQuestion.number, { score: Number(event.target.value) })} className={`${inputClassName} h-10 pr-10 text-xs`} /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">分</span></div></FormField>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] text-slate-400">当前答案</p><p className="mt-1.5 max-h-28 overflow-y-auto whitespace-pre-wrap break-words text-xs font-medium leading-5 text-slate-700">{activeQuestion.correctAnswer || '尚未填写'}</p></div>
            {activeQuestion.type === 'fill' && <FormField label="等价答案" hint="逗号分隔"><textarea value={activeQuestion.alternatives} onChange={event => updateQuestion(activeQuestion.number, { alternatives: event.target.value })} rows={2} className={`${inputClassName} h-auto py-2.5 text-xs`} placeholder="选填" /></FormField>}
            <p className="border-t border-slate-100 pt-4 text-[10px] leading-5 text-slate-400">点击选择题选项即可填涂，再次点击可取消。填空与写作内容会自动同步到题目列表。</p>
          </aside>}
        </div> : <QuestionList questions={questions} onChange={setQuestions} />}
        {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-xs leading-5 text-rose-600">{error}</p>}
      </div>
    </Modal>
  )
}
