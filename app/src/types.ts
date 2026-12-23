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

export interface AnswerKeyImport {
  suggestedName: string
  answers: { number: number; answer: string; score: number | null }[]
  essayAnswer: string
  essayScore: number | null
  totalScore: number
  warnings: string[]
}

export interface ExamSummary {
  id: string
  name: string
  description: string
  questionCount: number
  totalScore: number
  submissionCount: number
  createdAt: string
  sheetId?: string
}

export interface Exam extends ExamSummary {
  rubric: string
  questions: Question[]
}

export interface SheetQuestionMap {
  id: string
  name: string
  calibrated: boolean
  questions: { number: number; options: string[] }[]
}

export interface SubmissionSummary {
  id: string
  examId: string
  examName: string
  studentName: string
  status: 'pending' | 'grading' | 'reviewing' | 'completed' | 'failed'
  progress?: number
  errorMessage?: string
  score: number
  totalScore: number
  aiScore: number
  reviewCount: number
  createdAt: string
  mode: 'demo' | 'live'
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
  detail?: OmrAnswerDetail
}

export interface OmrAnswerDetail {
  engine: string
  status: 'answered' | 'blank' | 'multiple' | 'ambiguous'
  options: OmrOptionFeature[]
  anchors: number[][]
  imageSize: { width: number; height: number }
  pageIndex: number
}

export interface Submission extends SubmissionSummary {
  imageUrl: string
  imageUrls: string[]
  answers: Answer[]
}

export interface SubmissionStatus {
  id: string
  status: SubmissionSummary['status']
  progress: number
  errorMessage: string
  score: number
  totalScore: number
  reviewCount: number
  finishedAt: string
}

export interface Health {
  status: string
  version?: string
  mode: 'live'
}

export interface OmrOptionFeature {
  option: string
  bbox: number[]
  fillRatio: number
  darkRatio: number
  contrast: number
  score: number
  status: 'marked' | 'unmarked' | 'ambiguous'
}

export interface OmrQuestionResult {
  number: number
  answer: string
  status: 'answered' | 'blank' | 'multiple' | 'ambiguous' | 'missing'
  confidence: number
  margin: number
  reason: string
  options: OmrOptionFeature[]
}

export interface OmrTestResult {
  template: string
  imageSize: { width: number; height: number }
  alignment: {
    anchors: number[][]
    scaleX: number
    scaleY: number
    confidence: number
  }
  summary: {
    total: number
    answered: number
    blank: number
    multiple: number
    ambiguous: number
    missing: number
    reviewRequired: number
    autoAccepted: number
    averageConfidence: number
  }
  results: OmrQuestionResult[]
  debugImage: string
}

export type View = 'exams' | 'sheets' | 'upload' | 'omr' | 'results'

export interface SheetPageReport {
  width: number | null
  height: number | null
  anchors: number
  ok: boolean
  issues: string[]
}

export interface SheetValidation {
  ok: boolean
  pages: SheetPageReport[]
  issues: string[]
}

export interface SheetTemplate {
  id: string
  name: string
  templateKey: string
  filename: string
  pageCount: number
  active: boolean
  createdAt: string
  validation: SheetValidation
  calibrated: boolean
  previewUrls: string[]
}

export interface CalibrationBubble {
  option: string
  x: number
  y: number
  width: number
  height: number
}

export interface CalibrationPage {
  pageIndex: number
  anchors: [number, number][]
  questions: Record<string, { bubbles: CalibrationBubble[] }>
}

export interface SheetCalibration {
  schemaVersion: 2
  name?: string
  pages: CalibrationPage[]
}
