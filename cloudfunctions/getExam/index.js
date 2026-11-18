const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event) => {
  try {
    const wxContext = cloud.getWXContext()
    const openid = wxContext.OPENID
    const examId = event && event.examId
    if (!examId) {
      return { code: -1, message: '缺少 examId 参数', data: null }
    }
    const res = await db.collection('exams').doc(examId).get()
    const doc = res.data
    if (!doc || doc._openid !== openid) {
      return { code: -1, message: '试卷不存在', data: null }
    }
    const questions = (Array.isArray(doc.questions) ? doc.questions : []).map(q => ({
      id: q.id || q._id || '',
      number: Number(q.number) || 0,
      section: q.section || '',
      type: q.type || 'single',
      score: Number(q.score) || 0,
      correctAnswer: q.correctAnswer || '',
      alternatives: Array.isArray(q.alternatives) ? q.alternatives : []
    }))
    return {
      code: 0,
      message: 'success',
      data: {
        id: doc._id,
        name: doc.name || '',
        description: doc.description || '',
        rubric: doc.rubric || '',
        questionCount: questions.length,
        totalScore: Math.round(questions.reduce((sum, q) => sum + q.score, 0) * 10) / 10,
        submissionCount: Number(doc.submissionCount) || 0,
        createdAt: doc.createdAt || '',
        questions
      }
    }
  } catch (err) {
    console.error('[getExam] error:', err)
    return { code: -1, message: err.message || '服务异常', data: null }
  }
}
