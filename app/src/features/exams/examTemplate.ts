import type { QuestionType } from '@/types'

export type DraftQuestion = {
  number: number
  section: string
  type: QuestionType
  score: number
  correctAnswer: string
  alternatives: string
}

export const CHOICE_GROUPS = [
  { columns: 4, rows: [[1, 2, 3, 4, 5], [6, 7, 8, 9, 10], [11, 12, 13, 14, 15], [21, 22, 23, 24, 25]] },
  { columns: 4, rows: [[26, 27, 28, 29, 30], [31, 32, 33, 34, 35], [36, 37, 38, 39, 40], [41, 42, 43, 55, 56]] },
  { columns: 3, rows: [[57, 58, 59, 60, 61], [62, 63, 64, 65, 66], [67, 68, 69, 70, 71]] },
  { columns: 2, rows: [[72, 73, 74, 75, 76], [77, 78, 79, 80, 81]], sevenOptions: true },
  { columns: 1, rows: [[82]], sevenOptions: true },
]

export const FILL_GROUPS = {
  first: [[16, 17, 18], [19, 20]],
  second: [[44, 45, 46, 47], [48, 49, 50, 51]],
  last: [52, 53, 54],
}

export function sectionForType(type: QuestionType) {
  if (type === 'single' || type === 'multiple') return '一、选择题'
  if (type === 'fill') return '二、填空题'
  return '三、书面表达'
}

export function createTemplateQuestions(): DraftQuestion[] {
  const choiceNumbers = CHOICE_GROUPS.flatMap(group => group.rows.flat())
  const choices = choiceNumbers.map((number): DraftQuestion => ({
    number,
    section: '一、选择题',
    type: 'single',
    score: number >= 55 && number <= 77 ? 2 : 1,
    correctAnswer: '',
    alternatives: '',
  }))
  const fills = [...FILL_GROUPS.first.flat(), ...FILL_GROUPS.second.flat(), ...FILL_GROUPS.last].map((number): DraftQuestion => ({
    number,
    section: '二、填空题',
    type: 'fill',
    score: 1,
    correctAnswer: '',
    alternatives: '',
  }))
  const essay: DraftQuestion = { number: 83, section: '三、书面表达', type: 'essay', score: 15, correctAnswer: '', alternatives: '' }
  return [...choices, ...fills, essay].sort((a, b) => a.number - b.number)
}

export function emptyQuestion(number: number): DraftQuestion {
  return { number, section: '一、选择题', type: 'single', score: 1, correctAnswer: '', alternatives: '' }
}

export const questionTypeNames: Record<QuestionType, string> = { single: '单选题', multiple: '多选题', fill: '填空题', essay: '作文题' }
