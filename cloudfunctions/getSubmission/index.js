const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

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
    const submissionId = event && event.submissionId
    if (!submissionId) {
      return { code: -1, message: '缺少 submissionId 参数', data: null }
    }
    const res = await db.collection('submissions').doc(submissionId).get()
    const doc = res.data
    if (!doc || doc._openid !== openid) {
      return { code: -1, message: '批改记录不存在', data: null }
    }
    return { code: 0, message: 'success', data: mapSubmission(doc) }
  } catch (err) {
    console.error('[getSubmission] error:', err)
    return { code: -1, message: err.message || '服务异常', data: null }
  }
}
