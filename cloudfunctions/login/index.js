const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async () => {
  try {
    const wxContext = cloud.getWXContext()
    const openid = wxContext.OPENID
    const users = db.collection('users')
    const res = await users.where({ _openid: openid }).get()
    let nickname = '老师'
    if (res.data.length === 0) {
      await users.add({ data: { _openid: openid, nickname, createTime: db.serverDate() } })
    } else {
      nickname = res.data[0].nickname || nickname
    }
    return { code: 0, message: 'success', data: { openid, nickname } }
  } catch (err) {
    console.error('[login] error:', err)
    return { code: -1, message: err.message || '服务异常', data: null }
  }
}
