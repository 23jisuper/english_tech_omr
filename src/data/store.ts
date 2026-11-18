import { Answer, Exam, Question, QuestionType, Stats, Submission } from '@/types'

const DAY_MS = 24 * 60 * 60 * 1000
const BASE = Date.now()
const isoDaysAgo = (days: number, offsetMinutes = 0) =>
  new Date(BASE - days * DAY_MS - offsetMinutes * 60 * 1000).toISOString()

// 确定性伪随机：保证每次刷新页面 mock 数据一致
const rand = (seed: number): number => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

export interface ExamDoc extends Exam {
  questions: Question[]
}

const LETTERS = ['A', 'B', 'C', 'D']
let qSeq = 0

function question(
  number: number,
  section: string,
  type: QuestionType,
  score: number,
  correctAnswer: string
): Question {
  qSeq += 1
  return { id: `q${qSeq}`, number, section, type, score, correctAnswer, alternatives: [] }
}

function buildQuestions(
  spec: Array<{ section: string; type: QuestionType; score: number; answers: string[] }>,
  startNumber = 1
): Question[] {
  const list: Question[] = []
  let number = startNumber
  spec.forEach(item => {
    item.answers.forEach(ans => {
      list.push(question(number, item.section, item.type, item.score, ans))
      number += 1
    })
  })
  return list
}

const examA: ExamDoc = {
  id: 'exam_midterm',
  name: '期中英语质量检测',
  description: '七年级下学期期中考试，含听力与书面表达',
  rubric: '作文按内容、语言、结构三项综合评分，书写规范酌情加分',
  questionCount: 0,
  totalScore: 0,
  submissionCount: 0,
  createdAt: isoDaysAgo(14),
  questions: buildQuestions([
    { section: '听力理解', type: 'single', score: 2, answers: ['A', 'B', 'C', 'A', 'B'] },
    { section: '单项选择', type: 'single', score: 2, answers: ['C', 'A', 'D', 'B', 'C'] },
    { section: '完形填空', type: 'single', score: 2, answers: ['B', 'D', 'A', 'C', 'B'] },
    { section: '阅读理解', type: 'single', score: 4, answers: ['D', 'A', 'B', 'C', 'A'] },
    { section: '短文填空', type: 'fill', score: 2.5, answers: ['quickly', 'themselves', 'to visit', 'were invited'] },
    { section: '书面表达', type: 'essay', score: 20, answers: [''] }
  ])
}

const examB: ExamDoc = {
  id: 'exam_unit5',
  name: 'Unit 5 单元测试',
  description: '五单元基础知识与写作专项',
  rubric: '作文侧重语言准确性与内容完整性',
  questionCount: 0,
  totalScore: 0,
  submissionCount: 0,
  createdAt: isoDaysAgo(9),
  questions: buildQuestions([
    { section: '单项选择', type: 'single', score: 2, answers: ['B', 'D', 'A', 'C', 'B', 'A', 'D', 'C', 'B', 'A'] },
    { section: '阅读理解', type: 'single', score: 3, answers: ['C', 'D', 'A', 'B', 'C'] },
    { section: '书面表达', type: 'essay', score: 30, answers: [''] }
  ])
}

const examC: ExamDoc = {
  id: 'exam_mock1',
  name: '期末模拟卷（一）',
  description: '期末全真模拟，含任务型阅读',
  rubric: '作文按满分 20 分评定，重点考查谋篇布局',
  questionCount: 0,
  totalScore: 0,
  submissionCount: 0,
  createdAt: isoDaysAgo(3),
  questions: buildQuestions([
    { section: '听力理解', type: 'single', score: 1.5, answers: ['A', 'C', 'B', 'D', 'A', 'B', 'C', 'D'] },
    { section: '阅读理解', type: 'single', score: 2.5, answers: ['B', 'A', 'D', 'C', 'B', 'A', 'D', 'C'] },
    { section: '任务型阅读', type: 'fill', score: 2, answers: ['interesting', 'player', 'was built', 'more popular'] },
    { section: '书面表达', type: 'essay', score: 20, answers: [''] }
  ])
}

;[examA, examB, examC].forEach(exam => {
  exam.questionCount = exam.questions.length
  exam.totalScore = Math.round(exam.questions.reduce((sum, q) => sum + q.score, 0) * 10) / 10
})

export const mockExams: ExamDoc[] = [examA, examB, examC]

const ESSAY_SAMPLE =
  'Last weekend, I went to the park with my friends. We played basketball and had a picnic there. The weather was sunny and warm. I felt very happy because we spent a great time together.'

function buildAnswers(exam: ExamDoc, seed: number): Answer[] {
  return exam.questions.map((q, idx) => {
    const s = seed * 100 + idx
    const base: Answer = {
      id: `a${seed}_${idx + 1}`,
      questionId: q.id,
      number: q.number,
      section: q.section,
      type: q.type,
      maxScore: q.score,
      studentAnswer: '',
      correctAnswer: q.correctAnswer,
      score: 0,
      confidence: 0,
      feedback: '',
      needsReview: true,
      reviewed: false
    }
    if (q.type === 'essay') {
      base.studentAnswer = ESSAY_SAMPLE
      base.score = Math.round(q.score * (0.55 + rand(s) * 0.3) * 10) / 10
      base.confidence = 0.8
      base.feedback = 'AI 评分：内容完整、表达流畅，注意时态一致与词语搭配，可尝试更丰富的连接词。'
      return base
    }
    if (q.type === 'fill') {
      const ok = rand(s) > 0.4
      base.studentAnswer = ok ? q.correctAnswer : '（未识别）'
      base.score = ok ? q.score : 0
      base.confidence = ok ? 0.85 : 0.4
      base.feedback = ok ? '识别结果与参考答案一致。' : '识别置信度较低，请人工核对。'
      base.needsReview = !ok || rand(s + 1) < 0.15
      return base
    }
    const ok = rand(s) > 0.28
    if (q.type === 'single') {
      base.studentAnswer = ok
        ? q.correctAnswer
        : LETTERS.find(l => l !== q.correctAnswer) || 'A'
    } else {
      base.studentAnswer = ok ? q.correctAnswer : 'AB'
    }
    base.score = ok ? q.score : 0
    base.confidence = 0.9 + rand(s + 2) * 0.09
    base.feedback = ok ? 'OMR 识别与参考答案一致。' : 'OMR 识别与参考答案不一致。'
    base.needsReview = base.confidence < 0.6
    return base
  })
}

export function buildPendingAnswers(exam: ExamDoc): Answer[] {
  return exam.questions.map((q, idx) => ({
    id: `pa_${q.id}_${idx}`,
    questionId: q.id,
    number: q.number,
    section: q.section,
    type: q.type,
    maxScore: q.score,
    studentAnswer: '',
    correctAnswer: q.correctAnswer,
    score: 0,
    confidence: 0,
    feedback:
      q.type === 'essay'
        ? 'AI 作文评分将在服务端完成后更新，请人工复核。'
        : '等待识别结果，请人工录入。',
    needsReview: true,
    reviewed: false
  }))
}

const STUDENTS = ['王小明', '李华', '张伟', '刘洋', '陈静', '赵磊', '孙丽', '周杰', '吴敏', '郑浩', '冯雪', '许强']
const SHEET_IMG_IDS = [20, 24, 36, 48, 60]

function buildSubmission(seed: number): Submission {
  const exam = mockExams[(seed - 1) % mockExams.length]
  const completed = seed <= 7
  const answers = buildAnswers(exam, seed)
  if (completed) {
    answers.forEach(a => {
      a.reviewed = true
      a.needsReview = false
    })
  }
  const score = Math.round(answers.reduce((sum, a) => sum + a.score, 0) * 10) / 10
  const pages = seed % 3 === 0 ? 2 : 1
  return {
    id: `sub_${String(seed).padStart(3, '0')}`,
    examId: exam.id,
    examName: exam.name,
    studentName: STUDENTS[(seed - 1) % STUDENTS.length],
    status: completed ? 'completed' : 'reviewing',
    score,
    totalScore: exam.totalScore,
    aiScore: score,
    reviewCount: answers.filter(a => a.needsReview && !a.reviewed).length,
    createdAt: isoDaysAgo(seed, seed * 17),
    mode: 'omr+ai',
    imageUrls: Array.from(
      { length: pages },
      (_, p) => `https://picsum.photos/id/${SHEET_IMG_IDS[(seed + p) % SHEET_IMG_IDS.length]}/600/800`
    ),
    answers
  }
}

export const mockSubmissions: Submission[] = STUDENTS.map((_, i) => buildSubmission(i + 1))

export function getMockStats(): Stats {
  const pendingReview = mockSubmissions.filter(s =>
    s.answers.some(a => a.needsReview && !a.reviewed)
  ).length
  const percents = mockSubmissions
    .filter(s => s.totalScore > 0)
    .map(s => (100 * s.score) / s.totalScore)
  const averageScore = percents.length
    ? Math.round((percents.reduce((a, b) => a + b, 0) / percents.length) * 10) / 10
    : 0
  return {
    examCount: mockExams.length,
    submissionCount: mockSubmissions.length,
    pendingReview,
    averageScore
  }
}
