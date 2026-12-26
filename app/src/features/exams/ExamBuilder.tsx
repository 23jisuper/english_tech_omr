﻿﻿﻿import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, CheckCircle2, FileText, FileUp, ListOrdered, ScanLine } from 'lucide-react'
import { api } from '@/lib/api'
import type { Exam, SheetQuestionMap, SheetTemplate } from '@/types'
import Button from '@/components/ui/ActionButton'
import FormField, { inputClassName } from '@/components/ui/FormField'
import Modal from '@/components/ui/Modal'
import AnswerSheet from './AnswerSheet'
import QuestionList from './QuestionList'
import SubjectiveQuestions from './SubjectiveQuestions'
import TemplateAnswerSheet from './TemplateAnswerSheet'
import { createTemplateQuestions, sectionForType, type DraftQuestion } from './examTemplate'

export default function ExamBuilder({ initial, onClose, onSaved }: { initial?: Exam; onClose: () => void; onSaved: (exam: Exam) => Promise<void> }) {
  const [name, setName] = useState(initial?.name || '')
  const [description, setDescription] = useState(initial?.description || '')
  const [rubric, setRubric] = useState(initial?.rubric || '内容 30%，语言 40%，结构 20%，书写 10%。')
  const [questions, setQuestions] = useState<DraftQuestion[]>(() => initial
    ? initial.questions.map(question => ({ ...question, alternatives: question.alternatives.join(',') }))
    : createTemplateQuestions())
  const [sheetId, setSheetId] = useState(initial?.sheetId || '')
  const [sheetList, setSheetList] = useState<SheetTemplate[]>([])
  const [template, setTemplate] = useState<SheetQuestionMap | null>(null)
  const [templateLoading, setTemplateLoading] = useState(false)
  const [templateError, setTemplateError] = useState('')
  const [mode, setMode] = useState<'sheet' | 'list'>('sheet')
  const [panel, setPanel] = useState<'' | 'batch' | 'meta'>('')
  const [showSubjective, setShowSubjective] = useState(false)
  const [activeNumber, setActiveNumber] = useState(1)
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [batchStart, setBatchStart] = useState('1')
  const [batchEnd, setBatchEnd] = useState('82')
  const [batchScore, setBatchScore] = useState('1')
  const answerFileRef = useRef<HTMLInputElement>(null)
  const totalScore = useMemo(() => questions.reduce((sum, question) => sum + (question.score || 0), 0), [questions])
  const legacy = !!initial && !initial.sheetId && !sheetId
  const choiceQuestions = questions.filter(question => question.type === 'single' || question.type === 'multiple')
  const answeredChoices = choiceQuestions.filter(question => question.correctAnswer.trim()).length
  const toolsDisabled = !template && !legacy

  useEffect(() => {
    api.sheets().then(list => setSheetList(list.filter(sheet => sheet.calibrated))).catch(() => setSheetList([]))
  }, [])

  const autoPicked = useRef(false)
  useEffect(() => {
    if (autoPicked.current || initial?.sheetId || sheetId || !sheetList.length) return
    autoPicked.current = true
    setSheetId(sheetList[0].id)
  }, [sheetList, initial?.sheetId, sheetId])

  useEffect(() => {
    if (!sheetId) { setTemplate(null); setTemplateError(''); return }
    let alive = true
    setTemplateLoading(true)
    setTemplateError('')
    api.sheetQuestions(sheetId)
      .then(map => {
        if (!alive) return
        setTemplate(map)
        setQuestions(current => {
          const byNumber = new Map(current.map(question => [question.number, question]))
          const choices: DraftQuestion[] = map.questions.map(item => {
            const existing = byNumber.get(item.number)
            if (existing && (existing.type === 'single' || existing.type === 'multiple')) return existing
            return { number: item.number, section: '一、选择题', type: 'single', score: existing?.score ?? 1, correctAnswer: '', alternatives: '' }
          })
          const templateNumbers = new Set(map.questions.map(item => item.number))
          const subjective = current.filter(question =>
            (question.type === 'fill' || question.type === 'essay') && !templateNumbers.has(question.number))
          return [...choices, ...subjective].sort((a, b) => a.number - b.number)
        })
        const numbers = map.questions.map(item => item.number)
        if (numbers.length) {
          setBatchStart(String(numbers[0]))
          setBatchEnd(String(numbers[numbers.length - 1]))
        }
      })
      .catch(reason => {
        if (!alive) return
        setTemplate(null)
        setTemplateError(reason instanceof Error ? reason.message : '模板题号读取失败')
      })
      .finally(() => { if (alive) setTemplateLoading(false) })
    return () => { alive = false }
  }, [sheetId])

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

  const blockingReason = (): string => {
    if (!sheetId) {
      if (!legacy) return '请先选择这张试卷对应的答题卡模板'
    } else {
      if (templateLoading) return '正在读取模板题号，请稍候再保存'
      if (!template) return templateError || '答题卡模板读取失败，请重新选择模板'
    }
    if (!name.trim()) return '请填写试卷名称'
    const choices = questions.filter(question => question.type === 'single' || question.type === 'multiple')
    if (!choices.length) return '当前试卷没有可录入的选择题，请检查模板标定'
    const missingChoice = choices.filter(question => !question.correctAnswer.trim()).map(question => question.number)
    if (missingChoice.length) {
      const preview = missingChoice.slice(0, 8).join('、')
      const more = missingChoice.length > 8 ? ` 等 ${missingChoice.length} 题` : ''
      return `第 ${preview} 题${more}还未录入标准答案`
    }
    const missingFill = questions
      .filter(question => question.type === 'fill' && !question.correctAnswer.trim())
      .map(question => question.number)
    if (missingFill.length) {
      const preview = missingFill.slice(0, 8).join('、')
      const more = missingFill.length > 8 ? ` 等 ${missingFill.length} 题` : ''
      return `第 ${preview} 题${more}（填空）还未填写标准答案`
    }
    const badScore = questions.filter(question => !(question.score > 0)).map(question => question.number)
    if (badScore.length) return `第 ${badScore.slice(0, 8).join('、')} 题分值必须大于 0`
    const numbers = questions.map(question => question.number)
    const duplicated = [...new Set(numbers.filter((number, index) => numbers.indexOf(number) !== index))]
    if (duplicated.length) return `第 ${duplicated.slice(0, 8).join('、')} 题题号重复`
    return ''
  }

  const save = async () => {
    const reason = blockingReason()
    if (reason) { setError(reason); return }
    setSaving(true)
    setError('')
    const payload = {
      name: name.trim(),
      description: description.trim(),
      rubric,
      sheetId,
      questions: questions.map(question => ({ ...question, alternatives: question.alternatives.split(/[,，]/).map(value => value.trim()).filter(Boolean) })),
    }
    try {
      const saved = initial ? await api.updateExam(initial.id, payload) : await api.createExam(payload)
      await onSaved(saved)
    } catch (error) { setError(error instanceof Error ? error.message : '保存失败') } finally { setSaving(false) }
  }

  return (
    <Modal title={initial ? '编辑试卷' : '创建新试卷'} description={initial ? '修改题目会保留已有批改记录，仅删除题号会移除对应成绩' : '选定答题卡模板，按模板题号录入标准答案'} onClose={onClose} wide footer={
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <p className="text-xs text-ink-3">
          选择题已录 <b className={choiceQuestions.length > 0 && answeredChoices === choiceQuestions.length ? 'text-pine' : 'text-cinnabar'}>{answeredChoices}</b>/{choiceQuestions.length} 题
          <span className="mx-2 text-line-strong">·</span>共 {questions.length} 题 · 满分 {totalScore} 分
        </p>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>取消</Button><Button loading={saving} onClick={save} icon={<CheckCircle2 size={16} />}>保存试卷</Button></div>
      </div>
    }>
      <div className="space-y-4 p-5 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_260px]">
          <FormField label="试卷名称" required>
            <input autoFocus value={name} onChange={event => setName(event.target.value)} className={inputClassName} placeholder="例如：八年级英语期中测试" />
          </FormField>
          <FormField label="答题卡模板" hint={template ? `${template.questions.length} 道选择题` : undefined}>
            <select value={sheetId} onChange={event => { setSheetId(event.target.value); setError('') }} className={inputClassName}>
              <option value="">通用版式（不绑定模板）</option>
              {sheetList.map(sheet => <option key={sheet.id} value={sheet.id}>{sheet.name}</option>)}
            </select>
          </FormField>
        </div>
        {sheetList.length === 0 && <p className="text-[11px] text-ink-3">暂无已标定模板，请先在「答题卡管理」完成标定再绑定。</p>}
        {templateLoading && <p className="text-[11px] text-ink-3">正在读取模板题号…</p>}
        {templateError && <p className="text-[11px] text-cinnabar">{templateError}</p>}

        <div className="flex flex-wrap items-center gap-2 border-y border-line py-2.5">
          <input ref={answerFileRef} type="file" accept=".docx,.txt" className="hidden" onChange={event => { const file = event.target.files?.[0]; if (file) importAnswers(file); event.target.value = '' }} />
          <button type="button" disabled={importing || toolsDisabled} onClick={() => answerFileRef.current?.click()} title={toolsDisabled ? '请先选择答题卡模板' : undefined} className="inline-flex h-7 items-center gap-1 rounded-md border border-line-strong bg-paper-raised px-2.5 text-[11px] text-ink-2 transition-colors hover:border-ink-3 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40">
            <FileUp size={12} />{importing ? '解析中…' : '导入答案文件'}
          </button>
          <button type="button" disabled={toolsDisabled} onClick={() => setPanel(panel === 'batch' ? '' : 'batch')} title={toolsDisabled ? '请先选择答题卡模板' : undefined} className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${panel === 'batch' ? 'border-dai bg-dai-wash text-dai' : 'border-line-strong bg-paper-raised text-ink-2 hover:border-ink-3 hover:text-ink'}`}>
            <ListOrdered size={12} />批量设分
          </button>
          <button type="button" onClick={() => setPanel(panel === 'meta' ? '' : 'meta')} className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] transition-colors ${panel === 'meta' ? 'border-dai bg-dai-wash text-dai' : 'border-line-strong bg-paper-raised text-ink-2 hover:border-ink-3 hover:text-ink'}`}>
            <FileText size={12} />说明与细则
          </button>
          <div className="ml-auto flex rounded-md bg-paper-sunken/60 p-0.5">
            {([['sheet', '录答案'], ['list', '题目列表']] as const).map(([value, label]) => (
              <button key={value} type="button" onClick={() => setMode(value)} className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${mode === value ? 'bg-paper-raised text-ink shadow-sm' : 'text-ink-3 hover:text-ink'}`}>{label}</button>
            ))}
          </div>
        </div>

        {panel === 'batch' && (
          <section className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2 rounded-md border border-line bg-paper-sunken/30 p-3">
            <label className="text-[10px] text-ink-3">起始题号<input aria-label="批量起始题号" type="number" min={1} value={batchStart} onChange={event => setBatchStart(event.target.value)} className={`${inputClassName} mt-1 h-8 px-2 text-xs`} /></label>
            <label className="text-[10px] text-ink-3">结束题号<input aria-label="批量结束题号" type="number" min={1} value={batchEnd} onChange={event => setBatchEnd(event.target.value)} className={`${inputClassName} mt-1 h-8 px-2 text-xs`} /></label>
            <label className="text-[10px] text-ink-3">每题分值<input aria-label="批量每题分值" type="number" min={0.5} step={0.5} value={batchScore} onChange={event => setBatchScore(event.target.value)} className={`${inputClassName} mt-1 h-8 px-2 text-xs`} /></label>
            <Button type="button" size="sm" onClick={applyBatchScore}>应用</Button>
          </section>
        )}

        {panel === 'meta' && (
          <section className="space-y-3 rounded-md border border-line bg-paper-sunken/30 p-3">
            <FormField label="试卷说明"><input value={description} onChange={event => setDescription(event.target.value)} className={`${inputClassName} h-9 text-xs`} placeholder="年级、考试范围等（选填）" /></FormField>
            <FormField label="作文评分细则"><textarea value={rubric} onChange={event => setRubric(event.target.value)} rows={2} className={`${inputClassName} h-auto py-2 text-xs leading-5`} /></FormField>
          </section>
        )}

        {notice && <p className="rounded-md border border-pine/20 bg-pine-wash px-3.5 py-2.5 text-xs leading-5 text-pine">{notice}</p>}

        {mode === 'list' ? <QuestionList questions={questions} onChange={setQuestions} /> : (
          <div className="space-y-3">
            {template
              ? <TemplateAnswerSheet
                  examName={name}
                  template={template}
                  questions={questions}
                  activeNumber={activeNumber}
                  onActivate={setActiveNumber}
                  onAnswer={updateAnswer}
                  onReset={() => setQuestions(items => items.map(question =>
                    question.type === 'single' || question.type === 'multiple' ? { ...question, correctAnswer: '' } : question))}
                />
              : legacy ? <AnswerSheet examName={name} questions={questions} activeNumber={activeNumber} onActivate={setActiveNumber} onAnswer={updateAnswer} onReset={() => setQuestions(items => items.map(question => ({ ...question, correctAnswer: '' })))} />
              : <div className="rounded-md border border-dashed border-line-strong bg-paper-sunken/20 px-6 py-14 text-center">
                  <ScanLine size={26} strokeWidth={1.4} className="mx-auto text-ink-3" />
                  <p className="mt-4 font-serif text-sm font-medium tracking-wider text-ink">请先选择答题卡模板</p>
                  <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-ink-3">
                    不同答题卡的题号与选项数各不相同。选定模板后，这里会按该模板的题号结构生成录入界面。
                  </p>
                  {sheetList.length === 0 && <p className="mt-3 text-xs text-cinnabar">当前没有已标定的模板，请先到「答题卡管理」导入并完成标定。</p>}
                </div>}

            {template && (
              <section className="rounded-md border border-line bg-paper-raised">
                <button type="button" onClick={() => setShowSubjective(v => !v)} className="flex w-full items-center justify-between px-4 py-2.5 text-left">
                  <span className="flex items-center gap-2 text-xs font-medium text-ink">
                    <ChevronRight size={13} className={`text-ink-3 transition-transform ${showSubjective ? 'rotate-90' : ''}`} />
                    主观题（填空 / 作文）
                  </span>
                  <span className="text-[11px] text-ink-3">
                    {questions.filter(question => question.type === 'fill' || question.type === 'essay').length} 题
                    {!showSubjective && '，点击展开'}
                  </span>
                </button>
                {showSubjective && (
                  <div className="border-t border-line p-3">
                    <SubjectiveQuestions questions={questions} onChange={setQuestions} activeNumber={activeNumber} onActivate={setActiveNumber} bare />
                  </div>
                )}
              </section>
            )}
          </div>
        )}
        {error && <p role="alert" className="rounded-md bg-cinnabar-wash px-3.5 py-2.5 text-xs leading-5 text-cinnabar">{error}</p>}
      </div>
    </Modal>
  )
}
