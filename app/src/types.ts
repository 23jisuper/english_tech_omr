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
}

export interface Exam extends ExamSummary {
  rubric: string
  questions: Question[]
}

export interface SubmissionSummary {
  id: string
  examId: string
  examName: string
  studentName: string
  status: 'reviewing' | 'completed'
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

export interface Stats {
  examCount: number
  submissionCount: number
  pendingReview: number
  averageScore: number
}

export interface Health {
  status: string
  version?: string
  aiProvider: string
  aiConfigured: boolean
  mode: 'live'
  theme?: 'warm' | 'minimal'
  features?: { omrLab: boolean; sheetsManage: boolean }
}

export interface ModelTestResult {
  success: true
  model: string
  latencyMs: number
  message: string
  response: string
}

export type PromptKey = 'common' | 'fill' | 'essay'
export type RecognitionPrompts = Record<PromptKey, string>

export interface ConnectionSettings {
  baseUrl: string
  model: string
  timeout: number
  apiKeyMasked: string
  configured: boolean
}

export interface ConnectionInput {
  baseUrl: string
  apiKey: string
  model: string
  timeout: number
}

export interface AppSettings {
  configuredModels: string[]
  activeModel: string
  prompts: RecognitionPrompts
  defaultPrompts: RecognitionPrompts
  connection: ConnectionSettings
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

export type View = 'dashboard' | 'exams' | 'sheets' | 'upload' | 'omr' | 'results' | 'settings'

export interface SheetPageReport {
  width: number | null
  height: number | null
  anchors: number
  ok: boolean
  issues: string[]
}

export interface SheetValidation {
  ok: boolean
  builtin?: boolean
  pages: SheetPageReport[]
  issues: string[]
}

export interface SheetTemplate {
  id: string
  name: string
  templateKey: string
  filename: string
  pageCount: number
  isBuiltin: boolean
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

/** 自定义模板的可视化标定数据：四角定位标 + 各题选项气泡（模板页面像素坐标）。 */
export interface SheetCalibration {
  anchors: [number, number][]
  questions: Record<string, { bubbles: CalibrationBubble[] }>
}
