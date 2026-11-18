import { Submission } from '@/types'
import { mockSubmissions } from './store'

export default function listSubmissions(data: { examId?: string } | undefined): Submission[] {
  return mockSubmissions
    .filter(s => !data?.examId || s.examId === data.examId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .map(s => ({ ...s }))
}
