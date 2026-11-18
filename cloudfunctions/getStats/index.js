const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async () => {
  try {
    const wxContext = cloud.getWXContext()
    const openid = wxContext.OPENID
    const examCount = (await db.collection('exams').where({ _openid: openid }).count()).total
    const subRes = await db.collection('submissions').where({ _openid: openid }).limit(1000).get()
    let pendingReview = 0
    let percentSum = 0
    let percentCount = 0
    subRes.data.forEach(doc => {
      const answers = Array.isArray(doc.answers) ? doc.answers : []
      if (answers.some(a => a.needsReview && !a.reviewed)) pendingReview += 1
      const totalScore = Number(doc.totalScore) || 0
      if (totalScore > 0) {
        percentSum += (100 * (Number(doc.score) || 0)) / totalScore
        percentCount += 1
      }
    })
    return {
      code: 0,
      message: 'success',
      data: {
        examCount,
        submissionCount: subRes.data.length,
        pendingReview,
        averageScore: percentCount ? Math.round((percentSum / percentCount) * 10) / 10 : 0
      }
    }
  } catch (err) {
    console.error('[getStats] error:', err)
    return { code: -1, message: err.message || '服务异常', data: null }
  }
}
