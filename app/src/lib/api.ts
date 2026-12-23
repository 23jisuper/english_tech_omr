import type { AnswerKeyImport, CalibrationBubble, Exam, ExamSummary, Health, OmrTestResult, Question, SheetCalibration, SheetQuestionMap, SheetTemplate, Submission, SubmissionStatus, SubmissionSummary } from '@/types'

const API_ROOT = '/api'

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(API_ROOT + path, {
    ...options,
    headers: {
      ...(options?.body instanceof FormData ? options.headers : { 'Content-Type': 'application/json' }),
      ...options?.headers,
    },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(body?.detail || `请求失败（${response.status}）`)
  }
  if (response.status === 204) return undefined as T
  return response.json()
}

const blobCache = new Map<string, string>()

export async function loadImage(path: string): Promise<string> {
  const cached = blobCache.get(path)
  if (cached) return cached
  const target = path.startsWith(API_ROOT) ? path : API_ROOT + path
  const response = await fetch(target)
  if (!response.ok) throw new Error(`图片加载失败（${response.status}）`)
  const url = URL.createObjectURL(await response.blob())
  blobCache.set(path, url)
  return url
}

export const api = {
  health: () => request<Health>('/health'),
  exams: () => request<ExamSummary[]>('/exams'),
  exam: (id: string) => request<Exam>(`/exams/${id}`),
  createExam: (data: { name: string; description: string; rubric: string; sheetId?: string; questions: Partial<Question>[] }) =>
    request<Exam>('/exams', { method: 'POST', body: JSON.stringify(data) }),
  updateExam: (id: string, data: { name: string; description: string; rubric: string; sheetId?: string; questions: Partial<Question>[] }) =>
    request<Exam>(`/exams/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteExam: (id: string) => request<void>(`/exams/${id}`, { method: 'DELETE' }),
  sheets: () => request<SheetTemplate[]>('/sheets'),
  sheetQuestions: (id: string) => request<SheetQuestionMap>(`/sheets/${id}/questions`),
  importSheet: (name: string, file: File) => {
    const form = new FormData()
    form.append('name', name)
    form.append('file', file)
    return request<SheetTemplate>('/sheets/import', { method: 'POST', body: form })
  },
  importSheetJson: (name: string, file: File) => {
    const form = new FormData()
    form.append('name', name)
    form.append('file', file)
    return request<SheetTemplate>('/sheets/import-json', { method: 'POST', body: form })
  },
  exportSheet: async (id: string) => {
    const response = await fetch(`${API_ROOT}/sheets/${id}/export`)
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      throw new Error(body?.detail || `导出失败（${response.status}）`)
    }
    return response.blob()
  },
  activateSheet: (id: string) => request<SheetTemplate>(`/sheets/${id}/activate`, { method: 'POST' }),
  deleteSheet: (id: string) => request<void>(`/sheets/${id}`, { method: 'DELETE' }),
  getCalibration: (id: string) => request<SheetCalibration | null>(`/sheets/${id}/calibration`),
  saveCalibration: (id: string, spec: SheetCalibration) =>
    request<SheetTemplate>(`/sheets/${id}/calibration`, { method: 'PUT', body: JSON.stringify(spec) }),
  autoDetectSheet: (id: string, page = 1, order: 'column' | 'row' = 'column', anchorsOnly = false) => request<{ anchors: [number, number][]; questions: { bubbles: CalibrationBubble[] }[]; warnings?: string[] }>(`/sheets/${id}/auto-detect?page=${page}&order=${order}&anchors_only=${anchorsOnly}`),
  importAnswerKey: (file: File) => {
    const body = new FormData()
    body.append('file', file)
    return request<AnswerKeyImport>('/exams/import-answer-key', { method: 'POST', body })
  },
  submissions: () => request<SubmissionSummary[]>('/submissions'),
  submission: (id: string) => request<Submission>(`/submissions/${id}`),
  submissionStatus: (id: string) => request<SubmissionStatus>(`/submissions/${id}/status`),
  retrySubmission: (id: string) => request<SubmissionStatus>(`/submissions/${id}/retry`, { method: 'POST' }),
  upload: async (examId: string, studentName: string, files: File[], sheetId?: string) => {
    const body = new FormData()
    body.append('student_name', studentName)
    if (sheetId) body.append('sheet_id', sheetId)
    files.forEach(file => body.append('files', file))
    return request<Submission>(`/exams/${examId}/submissions`, { method: 'POST', body })
  },
  testOmr: (file: File, templateKey: string) => {
    const body = new FormData()
    body.append('file', file)
    body.append('template_key', templateKey)
    return request<OmrTestResult>('/omr/test', { method: 'POST', body })
  },
  review: (submissionId: string, answerId: string, data: { studentAnswer?: string; score?: number; reviewed?: boolean }) =>
    request<Submission>(`/submissions/${submissionId}/answers/${answerId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  finalize: (id: string) => request<Submission>(`/submissions/${id}/finalize`, { method: 'POST' }),
  deleteSubmission: (id: string) => request<void>(`/submissions/${id}`, { method: 'DELETE' }),
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}
