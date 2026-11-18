const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

function mapExam(doc) {
  const questions = Array.isArray(doc.questions) ? doc.questions : []
  return {
    id: doc._id,
    name: doc.name || '',
    description: doc.description || '',
    rubric: doc.rubric || '',
    questionCount: questions.length,
    totalScore: Math.round(questions.reduce((sum, q) => sum + (Number(q.score) || 0), 0) * 10) / 10,
    submissionCount: Number(doc.submissionCount) || 0,
    createdAt: doc.createdAt || ''
  }
}

exports.main = async () => {
  try {
    const wxContext = cloud.getWXContext()
    const openid = wxContext.OPENID
    const res = await db.collection('exams').where({ _openid: openid }).orderBy('createdAt', 'desc').limit(100).get()
    return { code: 0, message: 'success', data: res.data.map(mapExam) }
  } catch (err) {
    console.error('[listExams] error:', err)
    return { code: -1, message: err.message || '服务异常', data: null }
  }
}
