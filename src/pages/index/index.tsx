import React, { useCallback, useEffect, useState } from 'react'
import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import styles from './index.module.scss'
import { callFunction } from '@/services/cloud'
import { Stats, Submission } from '@/types'
import StatusTag from '@/components/StatusTag'
import EmptyState from '@/components/EmptyState'
import { formatDateTime, greetingByHour } from '@/utils/format'

interface QuickAction {
  key: string
  label: string
  iconText: string
  iconClass: string
  url: string
  isTab: boolean
}

const QUICK_ACTIONS: QuickAction[] = [
  { key: 'grade', label: '去批改', iconText: '批', iconClass: styles.quickIconPrimary, url: '/pages/grade/index', isTab: true },
  { key: 'records', label: '批改记录', iconText: '记', iconClass: styles.quickIconWarning, url: '/pages/records/index', isTab: true },
  { key: 'exams', label: '试卷管理', iconText: '卷', iconClass: styles.quickIconSuccess, url: '/pages/exams/index', isTab: false },
  { key: 'sheets', label: '答题卡', iconText: '卡', iconClass: styles.quickIconInfo, url: '/pages/sheets/index', isTab: false }
]

function IndexPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [recent, setRecent] = useState<Submission[]>([])

  const loadData = useCallback(() => {
    callFunction<Stats>('getStats')
      .then(setStats)
      .catch(err => console.error('[Index] getStats failed:', err))
    callFunction<Submission[]>('listSubmissions', {})
      .then(list => setRecent(list.slice(0, 5)))
      .catch(err => console.error('[Index] listSubmissions failed:', err))
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleAction = (action: QuickAction) => {
    if (action.isTab) {
      Taro.switchTab({ url: action.url })
    } else {
      Taro.navigateTo({ url: action.url })
    }
  }

  const handleRecordTap = (item: Submission) => {
    Taro.navigateTo({ url: `/pages/submission-detail/index?id=${item.id}` })
  }

  const statItems = [
    { label: '试卷总数', value: stats ? stats.examCount : 0, unit: '份' },
    { label: '已批改', value: stats ? stats.submissionCount : 0, unit: '份' },
    { label: '待复核记录', value: stats ? stats.pendingReview : 0, unit: '份' },
    { label: '平均得分率', value: stats ? stats.averageScore : 0, unit: '%' }
  ]

  return (
    <View className={styles.page}>
      <View className={styles.header}>
        <Text className={styles.headerGreeting}>{greetingByHour(new Date().getHours())}，王老师</Text>
        <Text className={styles.headerSub}>拍照上传答题卡，AI 辅助批改更高效</Text>
      </View>

      <View className={styles.statsGrid}>
        {statItems.map(item => (
          <View key={item.label} className={styles.statCard}>
            <Text>
              <Text className={styles.statValue}>{item.value}</Text>
              <Text className={styles.statUnit}>{item.unit}</Text>
            </Text>
            <Text className={styles.statLabel}>{item.label}</Text>
          </View>
        ))}
      </View>

      <Text className={styles.sectionTitle}>快捷入口</Text>
      <View className={styles.quickGrid}>
        {QUICK_ACTIONS.map(action => (
          <View key={action.key} className={styles.quickItem} onClick={() => handleAction(action)}>
            <View className={`${styles.quickIcon} ${action.iconClass}`}>
              <Text className={styles.quickIconText}>{action.iconText}</Text>
            </View>
            <Text className={styles.quickLabel}>{action.label}</Text>
          </View>
        ))}
      </View>

      <Text className={styles.sectionTitle}>最近批改</Text>
      {recent.length === 0 ? (
        <EmptyState text='暂无批改记录' hint='点击「去批改」上传第一份答题卡' />
      ) : (
        recent.map(item => (
          <View key={item.id} className={styles.recordCard} onClick={() => handleRecordTap(item)}>
            <View className={styles.recordTop}>
              <Text className={styles.recordStudent}>{item.studentName}</Text>
              <StatusTag status={item.status} />
            </View>
            <View className={styles.recordMeta}>
              <Text className={styles.recordExam}>{item.examName}</Text>
              <View className={styles.recordScoreWrap}>
                <Text className={styles.recordScore}>{item.score}</Text>
                <Text className={styles.recordTotal}>/{item.totalScore}</Text>
              </View>
            </View>
            <Text className={styles.recordTime}>{formatDateTime(item.createdAt)}</Text>
          </View>
        ))
      )}
    </View>
  )
}

export default IndexPage
