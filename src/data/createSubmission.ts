import { mockExams, mockSubmissions, buildPendingAnswers } from './store'

export default function createSubmission(data: {
  examId: string
  studentName: string
  images: string[]
}): string {
  const exam = mockExams.find(e => e.id === data?.examId)
  if (!exam) throw new Error('试卷不存在')
  const answers = buildPendingAnswers(exam)
  mockSubmissions.unshift({
    id: `sub_${Date.now()}`,
    examId: exam.id,
    examName: exam.name,
    studentName: String(data?.studentName || '').trim(),
    status: 'reviewing',
    score: 0,
    totalScore: exam.totalScore,
    aiScore: 0,
    reviewCount: answers.filter(a => a.needsReview && !a.reviewed).length,
    createdAt: new Date().toISOString(),
    mode: 'upload',
    imageUrls: data?.images?.length ? [...data.images] : ['https://picsum.photos/id/20/600/800'],
    answers
  })
  return mockSubmissions[0].id
}
