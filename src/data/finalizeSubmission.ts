import { Submission } from '@/types'
import { mockSubmissions } from './store'

export default function finalizeSubmission(data: { submissionId: string }): Submission {
  const sub = mockSubmissions.find(s => s.id === data?.submissionId)
  if (!sub) throw new Error('批改记录不存在')
  const pending = sub.answers.filter(a => a.needsReview && !a.reviewed).length
  if (pending > 0) throw new Error(`仍有 ${pending} 道题待复核，完成后才能发布成绩`)
  sub.status = 'completed'
  return { ...sub }
}
