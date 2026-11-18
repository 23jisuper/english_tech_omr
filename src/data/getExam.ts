import { Exam } from '@/types'
import { mockExams } from './store'

export default function getExam(data: { examId: string } | undefined): Exam {
  const exam = mockExams.find(e => e.id === data?.examId)
  if (!exam) throw new Error('试卷不存在')
  return { ...exam, questions: [...exam.questions] }
}
