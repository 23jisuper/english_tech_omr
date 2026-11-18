const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

function normalize(value) {
  return String(value || '').replace(/[\s,，;；、]/g, '').toUpperCase()
}

function isCorrect(answer, studentAnswer) {
  const correct = normalize(answer.correctAnswer)
  const student = normalize(studentAnswer)
  if (!student) return false
  if (correct.length > 1) {
    const keys = correct.split('')
    return keys.every(ch => student.includes(ch)) && student.split('').every(ch => keys.includes(ch))
  }
  return student === correct
}

function mapSubmission(doc) {
  const answers = Array.isArray(doc.answers) ? doc.answers : []
  return {
    id: doc._id,
    examId: doc.examId || '',
    examName: doc.examName || '',
    studentName: doc.studentName || '',
    status: doc.status || 'reviewing',
    score: Number(doc.score) || 0,
    totalScore: Number(doc.totalScore) || 0,
    aiScore: Number(doc.aiScore) || 0,
    reviewCount: answers.filter(a => a.needsReview && !a.reviewed).length,
    createdAt: doc.createdAt || '',
    mode: doc.mode || 'upload',
    imageUrls: Array.isArray(doc.imageFileIds) ? doc.imageFileIds : [],
    answers
  }
}

exports.main = async (event) => {
  try {
    const wxContext = cloud.getWXContext()
    const openid = wxContext.OPENID
    const { submissionId, answerId, studentAnswer, score, reviewed } = event || {}
    if (!submissionId || !answerId) {
      return { code: -1, message: '参数不完整：需要 submissionId 与 answerId', data: null }
    }
    const res = await db.collection('submissions').doc(submissionId).get()
    const doc = res.data
    if (!doc || doc._openid !== openid) {
      return { code: -1, message: '批改记录不存在', data: null }
    }
    const answers = Array.isArray(doc.answers) ? doc.answers : []
    const answer = answers.find(a => a.id === answerId)
    if (!answer) {
      return { code: -1, message: '答案记录不存在', data: null }
    }
    if (studentAnswer !== undefined && studentAnswer !== null) {
      answer.studentAnswer = String(studentAnswer).trim()
      if (answer.type !== 'essay') {
        const ok = isCorrect(answer, answer.studentAnswer)
        answer.score = ok ? answer.maxScore : 0
        answer.feedback = ok ? '人工确认答案正确。' : '人工确认答案错误。'
        answer.confidence = 1
      }
    }
    if (score !== undefined && score !== null && answer.type === 'essay') {
      const val = Number(score)
      if (!Number.isNaN(val)) {
        answer.score = Math.round(Math.max(0, Math.min(answer.maxScore, val)) * 10) / 10
      }
      answer.feedback = '教师复核作文评分。'
    }
    if (reviewed !== undefined) {
      answer.reviewed = Boolean(reviewed)
      if (answer.reviewed) answer.needsReview = false
    }
    const total = Math.round(answers.reduce((sum, a) => sum + (Number(a.score) || 0), 0) * 10) / 10
    await db.collection('submissions').doc(submissionId).update({
      data: { answers, score: total, aiScore: total }
    })
    doc.answers = answers
    doc.score = total
    doc.aiScore = total
    return { code: 0, message: 'success', data: mapSubmission(doc) }
  } catch (err) {
    console.error('[reviewAnswer] error:', err)
    return { code: -1, message: err.message || '服务异常', data: null }
  }
}
