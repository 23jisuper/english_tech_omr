import { Submission } from '@/types'
import { gradeObjective } from '@/utils/grading'
import { mockSubmissions } from './store'

export default function reviewAnswer(data: {
  submissionId: string
  answerId: string
  studentAnswer?: string
  score?: number
  reviewed?: boolean
}): Submission {
  const sub = mockSubmissions.find(s => s.id === data?.submissionId)
  if (!sub) throw new Error('批改记录不存在')
  const answer = sub.answers.find(a => a.id === data?.answerId)
  if (!answer) throw new Error('答案记录不存在')
  if (data?.studentAnswer !== undefined && data?.studentAnswer !== null) {
    answer.studentAnswer = String(data.studentAnswer).trim()
    if (answer.type !== 'essay') {
      const ok = gradeObjective(answer.correctAnswer, [], answer.studentAnswer)
      answer.score = ok ? answer.maxScore : 0
      answer.feedback = ok ? '人工确认答案正确。' : '人工确认答案错误。'
      answer.confidence = 1
    }
  }
  if (data?.score !== undefined && data?.score !== null && answer.type === 'essay') {
    const val = Number(data.score)
    if (!Number.isNaN(val)) answer.score = Math.round(Math.max(0, Math.min(answer.maxScore, val)) * 10) / 10
    answer.feedback = '教师复核作文评分。'
  }
  if (data?.reviewed !== undefined) {
    answer.reviewed = Boolean(data.reviewed)
    if (answer.reviewed) answer.needsReview = false
  }
  sub.score = Math.round(sub.answers.reduce((sum, a) => sum + a.score, 0) * 10) / 10
  sub.aiScore = sub.score
  sub.reviewCount = sub.answers.filter(a => a.needsReview && !a.reviewed).length
  return { ...sub }
}
