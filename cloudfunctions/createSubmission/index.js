const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event) => {
  try {
    const wxContext = cloud.getWXContext()
    const openid = wxContext.OPENID
    const examId = event && event.examId
    const studentName = String((event && event.studentName) || '').trim()
    const images = Array.isArray(event && event.images) ? event.images : []
    if (!examId || !studentName) {
      return { code: -1, message: '参数不完整：需要 examId 与 studentName', data: null }
    }
    const examRes = await db.collection('exams').doc(examId).get()
    const exam = examRes.data
    if (!exam || exam._openid !== openid) {
      return { code: -1, message: '试卷不存在', data: null }
    }
    const questions = Array.isArray(exam.questions) ? exam.questions : []
    const now = Date.now()
    const answers = questions.map(q => ({
      id: `a_${now}_${q.number}`,
      questionId: q.id || q._id || '',
      number: Number(q.number) || 0,
      section: q.section || '',
      type: q.type || 'single',
      maxScore: Number(q.score) || 0,
      studentAnswer: '',
      correctAnswer: q.correctAnswer || '',
      score: 0,
      confidence: 0,
      feedback: q.type === 'essay' ? 'AI 作文评分将在服务端完成后更新，请人工复核。' : '等待识别结果，请人工录入。',
      needsReview: true,
      reviewed: false
    }))
    const totalScore = Math.round(questions.reduce((sum, q) => sum + (Number(q.score) || 0), 0) * 10) / 10
    const addRes = await db.collection('submissions').add({
      data: {
        _openid: openid,
        examId,
        examName: exam.name || '',
        studentName,
        status: 'reviewing',
        score: 0,
        totalScore,
        aiScore: 0,
        mode: 'upload',
        imageFileIds: images,
        answers,
        createdAt: db.serverDate()
      }
    })
    console.log('[createSubmission] created:', addRes._id)
    return { code: 0, message: 'success', data: addRes._id }
  } catch (err) {
    console.error('[createSubmission] error:', err)
    return { code: -1, message: err.message || '服务异常', data: null }
  }
}
