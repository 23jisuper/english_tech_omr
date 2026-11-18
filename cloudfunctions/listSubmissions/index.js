const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

function countPending(answers) {
  return (Array.isArray(answers) ? answers : []).filter(a => a.needsReview && !a.reviewed).length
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
    reviewCount: countPending(answers),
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
    let query = { _openid: openid }
    if (event && event.examId) {
      query = { _openid: openid, examId: event.examId }
    }
    const res = await db.collection('submissions').where(query).orderBy('createdAt', 'desc').limit(100).get()
    return { code: 0, message: 'success', data: res.data.map(mapSubmission) }
  } catch (err) {
    console.error('[listSubmissions] error:', err)
    return { code: -1, message: err.message || '服务异常', data: null }
  }
}
