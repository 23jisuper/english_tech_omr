import React, { useEffect, useState } from 'react'
import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import styles from './index.module.scss'
import { callFunction } from '@/services/cloud'
import { UserInfo } from '@/types'

interface MenuItem {
  key: string
  label: string
  desc: string
  url: string
}

const MENU_ITEMS: MenuItem[] = [
  { key: 'exams', label: '试卷管理', desc: '查看试卷与题目', url: '/pages/exams/index' },
  { key: 'createExam', label: '新建试卷', desc: '录入题目与答案', url: '/pages/create-exam/index' },
  { key: 'sheets', label: '答题卡管理', desc: '选择与标定模板', url: '/pages/sheets/index' },
  { key: 'settings', label: '设置', desc: '模型与提示词配置', url: '/pages/settings/index' }
]

function MinePage() {
  const [user, setUser] = useState<UserInfo | null>(null)

  useEffect(() => {
    callFunction<UserInfo>('login', {})
      .then(setUser)
      .catch(err => console.error('[Mine] login failed:', err))
  }, [])

  const handleMenuTap = (item: MenuItem) => {
    Taro.navigateTo({ url: item.url })
  }

  return (
    <View className={styles.page}>
      <View className={styles.header}>
        <View className={styles.avatar}>
          <Text>{(user && user.nickname) || '师'}</Text>
        </View>
        <View className={styles.userInfo}>
          <Text className={styles.nickname}>{(user && user.nickname) || '英语老师'}</Text>
          <Text className={styles.openid}>ID：{(user && user.openid) || '--'}</Text>
        </View>
      </View>

      <View className={styles.menuCard}>
        {MENU_ITEMS.map(item => (
          <View key={item.key} className={styles.menuItem} onClick={() => handleMenuTap(item)}>
            <Text className={styles.menuLabel}>{item.label}</Text>
            <Text className={styles.menuDesc}>{item.desc}</Text>
            <Text className={styles.menuArrow}>›</Text>
          </View>
        ))}
      </View>

      <Text className={styles.footer}>英语智评 · 让批改更轻松</Text>
    </View>
  )
}

export default MinePage
