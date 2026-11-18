/**
 * 客观题判分：与参考答案/备选答案比对（大小写、空格、分隔符不敏感）。
 * 多选按字母集合比较；单选支持备选答案。
 */
export function gradeObjective(
  correctAnswer: string,
  alternatives: string[],
  studentAnswer: string
): boolean {
  const normalize = (s: string) => String(s || '').replace(/[\s,，;；、]/g, '').toUpperCase()
  const correct = normalize(correctAnswer)
  const student = normalize(studentAnswer)
  if (!student) return false
  if (correct.length > 1) {
    const keys = correct.split('')
    return (
      keys.every(ch => student.includes(ch)) &&
      student.split('').every(ch => keys.includes(ch))
    )
  }
  return (
    student === correct ||
    alternatives.some(a => normalize(a) === student)
  )
}
