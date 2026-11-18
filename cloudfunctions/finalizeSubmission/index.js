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
    const answers = Array.isArray(doc.answers) ? doc.answers : []
    const pending = answers.filter(a => a.needsReview && !a.reviewed).length
    if (pending > 0) {
      return { code: -1, message: `仍有 ${pending} 道题待复核，完成后才能发布成绩`, data: null }
    }
    await db.collection('submissions').doc(submissionId).update({ data: { status: 'completed' } })
    doc.status = 'completed'
    return { code: 0, message: 'success', data: mapSubmission(doc) }
  } catch (err) {
    console.error('[finalizeSubmission] error:', err)
    return { code: -1, message: err.message || '服务异常', data: null }
  }
}
