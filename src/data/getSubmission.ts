import { Submission } from '@/types'
import { mockSubmissions } from './store'

export default function getSubmission(data: { submissionId: string } | undefined): Submission {
  const sub = mockSubmissions.find(s => s.id === data?.submissionId)
  if (!sub) throw new Error('批改记录不存在')
  return { ...sub }
}
