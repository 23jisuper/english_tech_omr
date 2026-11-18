import type { AnswerKeyImport, AppSettings, CalibrationBubble, ConnectionInput, Exam, ExamSummary, Health, ModelTestResult, OmrTestResult, Question, SheetCalibration, SheetTemplate, Stats, Submission, SubmissionSummary } from '@/types'

const API_ROOT = '/api'
const TOKEN_KEY = 'english-grading-token'
const USER_KEY = 'english-grading-user'

export function currentSession() {
  return {
    token: localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '',
    username: localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY) || '老师',
  }
}

export function saveSession(token: string, username: string, remember: boolean) {
  const storage = remember ? localStorage : sessionStorage
  storage.setItem(TOKEN_KEY, token)
  storage.setItem(USER_KEY, username)
}

export function clearSession() {
  for (const storage of [localStorage, sessionStorage]) {
    storage.removeItem(TOKEN_KEY)
    storage.removeItem(USER_KEY)
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const session = currentSession()
  const response = await fetch(API_ROOT + path, {
    ...options,
    headers: {
      ...(options?.body instanceof FormData ? options.headers : { 'Content-Type': 'application/json' }),
      ...options?.headers,
      ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
    },
  })
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) {
      clearSession()
      window.location.reload()
      throw new Error('登录已失效，请重新登录')
    }
    const body = await response.json().catch(() => null)
    throw new Error(body?.detail || `请求失败（${response.status}）`)
  }
  if (response.status === 204) return undefined as T
  return response.json()
}

/** 带鉴权加载图片并转为 blob URL（img 标签无法携带 Bearer token）。
 *  同一地址在会话内缓存复用，避免翻页重复请求。 */
const blobCache = new Map<string, string>()

export async function loadImage(path: string): Promise<string> {
  const cached = blobCache.get(path)
  if (cached) return cached
  const target = path.startsWith(API_ROOT) ? path : API_ROOT + path
  const session = currentSession()
  const response = await fetch(target, {
    headers: session.token ? { Authorization: `Bearer ${session.token}` } : {},
  })
  if (!response.ok) {
    if (response.status === 401) {
      clearSession()
      window.location.reload()
      throw new Error('登录已失效，请重新登录')
    }
    throw new Error(`图片加载失败（${response.status}）`)
  }
  const url = URL.createObjectURL(await response.blob())
  blobCache.set(path, url)
  return url
}

export const api = {
  health: () => request<Health>('/health'),
  login: (data: { username: string; password: string }) =>
    request<{ token: string; username: string }>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  authStatus: () => request<{ required: boolean; initialized: boolean; username?: string }>('/auth/status'),
  initAuth: (password: string) => request<{ token: string; username: string }>('/auth/init', { method: 'POST', body: JSON.stringify({ password }) }),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  settings: () => request<AppSettings>('/settings'),
  saveSettings: (data: { activeModel: string; prompts: AppSettings['prompts']; connection?: ConnectionInput }) =>
    request<AppSettings>('/settings', { method: 'PUT', body: JSON.stringify(data) }),
  stats: () => request<Stats>('/stats'),
  exams: () => request<ExamSummary[]>('/exams'),
  exam: (id: string) => request<Exam>(`/exams/${id}`),
  createExam: (data: { name: string; description: string; rubric: string; questions: Partial<Question>[] }) =>
    request<Exam>('/exams', { method: 'POST', body: JSON.stringify(data) }),
  updateExam: (id: string, data: { name: string; description: string; rubric: string; questions: Partial<Question>[] }) =>
    request<Exam>(`/exams/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteExam: (id: string) => request<void>(`/exams/${id}`, { method: 'DELETE' }),
  sheets: () => request<SheetTemplate[]>('/sheets'),
  importSheet: (name: string, file: File) => {
    const form = new FormData()
    form.append('name', name)
    form.append('file', file)
    return request<SheetTemplate>('/sheets/import', { method: 'POST', body: form })
  },
  activateSheet: (id: string) => request<SheetTemplate>(`/sheets/${id}/activate`, { method: 'POST' }),
  deleteSheet: (id: string) => request<void>(`/sheets/${id}`, { method: 'DELETE' }),
  getCalibration: (id: string) => request<SheetCalibration | null>(`/sheets/${id}/calibration`),
  saveCalibration: (id: string, spec: SheetCalibration) =>
    request<SheetTemplate>(`/sheets/${id}/calibration`, { method: 'PUT', body: JSON.stringify(spec) }),
  autoDetectSheet: (id: string) => request<{ anchors: [number, number][]; questions: { bubbles: CalibrationBubble[] }[] }>(`/sheets/${id}/auto-detect`),
  importAnswerKey: (file: File) => {
    const body = new FormData()
    body.append('file', file)
    return request<AnswerKeyImport>('/exams/import-answer-key', { method: 'POST', body })
  },
  submissions: () => request<SubmissionSummary[]>('/submissions'),
  submission: (id: string) => request<Submission>(`/submissions/${id}`),
  upload: async (examId: string, studentName: string, files: File[], sheetId?: string) => {
    const body = new FormData()
    body.append('student_name', studentName)
    if (sheetId) body.append('sheet_id', sheetId)
    files.forEach(file => body.append('files', file))
    return request<Submission>(`/exams/${examId}/submissions`, { method: 'POST', body })
  },
  testModel: (data: { baseUrl?: string; apiKey?: string; model?: string; timeout?: number }) =>
    request<ModelTestResult>('/ai/test', { method: 'POST', body: JSON.stringify(data) }),
  testOmr: (file: File, questionNumbers: string, questionType: 'single' | 'multiple', templateKey = 'english-standard-v1') => {
    const body = new FormData()
    body.append('file', file)
    body.append('question_numbers', questionNumbers)
    body.append('question_type', questionType)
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
