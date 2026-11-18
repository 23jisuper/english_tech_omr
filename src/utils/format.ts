import dayjs from 'dayjs'
import { QuestionType, SubmissionStatus } from '@/types'

export function formatDateTime(value: string | Date): string {
  return dayjs(value).format('MM-DD HH:mm')
}

export function formatFullDate(value: string | Date): string {
  return dayjs(value).format('YYYY-MM-DD')
}

export function questionTypeLabel(type: QuestionType | string): string {
  switch (type) {
    case 'single':
      return '单选'
    case 'multiple':
      return '多选'
    case 'fill':
      return '填空'
    case 'essay':
      return '作文'
    default:
      return '题目'
  }
}

export function statusLabel(status: SubmissionStatus | string): string {
  return status === 'completed' ? '已完成' : '批改中'
}

export function greetingByHour(hour: number): string {
  if (hour < 6) return '凌晨好'
  if (hour < 12) return '上午好'
  if (hour < 18) return '下午好'
  return '晚上好'
}
