export type QuestionType = 'single' | 'multiple' | 'fill' | 'essay'

export interface Question {
  id: string
  number: number
  section: string
  type: QuestionType
  score: number
  correctAnswer: string
  alternatives: string[]
}

export interface Exam {
  id: string
  name: string
  description: string
  rubric: string
  questionCount: number
  totalScore: number
  submissionCount: number
  createdAt: string
  questions?: Question[]
}

export interface Answer {
  id: string
  questionId: string
  number: number
  section: string
  type: QuestionType
  maxScore: number
  studentAnswer: string
  correctAnswer: string
  score: number
  confidence: number
  feedback: string
  needsReview: boolean
  reviewed: boolean
}

export type SubmissionStatus = 'reviewing' | 'completed'

export interface Submission {
  id: string
  examId: string
  examName: string
  studentName: string
  status: SubmissionStatus
  score: number
  totalScore: number
  aiScore: number
  reviewCount: number
  createdAt: string
  mode: string
  imageUrls: string[]
  answers: Answer[]
}

export interface Stats {
  examCount: number
  submissionCount: number
  pendingReview: number
  averageScore: number
}

export interface UserInfo {
  openid: string
  nickname: string
}
