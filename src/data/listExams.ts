import { Exam } from '@/types'
import { mockExams } from './store'

export default function listExams(): Exam[] {
  return [...mockExams]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .map(e => ({ ...e }))
}
