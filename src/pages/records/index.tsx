import React, { useCallback, useEffect, useState } from 'react'
import { View, Text, ScrollView } from '@tarojs/components'
import Taro, { usePullDownRefresh } from '@tarojs/taro'
import classnames from 'classnames'
import styles from './index.module.scss'
import { callFunction } from '@/services/cloud'
import { Exam, Submission } from '@/types'
import StatusTag from '@/components/StatusTag'
import EmptyState from '@/components/EmptyState'
import { formatDateTime } from '@/utils/format'

function RecordsPage() {
  const [exams, setExams] = useState<Exam[]>([])
  const [examId, setExamId] = useState('')
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [loading, setLoading] = useState(true)

  const loadSubmissions = useCallback(async (filterExamId: string) => {
    setLoading(true)
    try {
      const list = await callFunction<Submission[]>('listSubmissions', { examId: filterExamId || undefined })
      setSubmissions(list)
    } catch (err) {
      console.error('[Records] listSubmissions failed:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    callFunction<Exam[]>('listExams')
      .then(setExams)
      .catch(err => console.error('[Records] listExams failed:', err))
    loadSubmissions('')
  }, [loadSubmissions])

  usePullDownRefresh(() => {
    loadSubmissions(examId).finally(() => Taro.stopPullDownRefresh())
  })

  const switchFilter = (id: string) => {
    setExamId(id)
    loadSubmissions(id)
  }

  const handleRecordTap = (item: Submission) => {
    Taro.navigateTo({ url: `/pages/submission-detail/index?id=${item.id}` })
  }

  return (
    <View className={styles.page}>
      <View className={styles.filterBar}>
        <ScrollView scrollX className={styles.filterScroll} enhanced showScrollbar={false}>
          <View className={styles.filterRow}>
            <View
              className={classnames(styles.chip, examId === '' && styles.chipActive)}
              onClick={() => switchFilter('')}
            >
              全部
            </View>
            {exams.map(exam => (
              <View
                key={exam.id}
                className={classnames(styles.chip, examId === exam.id && styles.chipActive)}
                onClick={() => switchFilter(exam.id)}
              >
                {exam.name}
              </View>
            ))}
          </View>
        </ScrollView>
      </View>

      <View className={styles.list}>
        {!loading && submissions.length === 0 ? (
          <EmptyState text='暂无批改记录' hint='切换筛选或去批改上传答题卡' />
        ) : (
          submissions.map(item => (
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
              <View className={styles.recordBottom}>
                <Text className={styles.recordTime}>{formatDateTime(item.createdAt)}</Text>
                {item.reviewCount > 0 ? (
                  <Text className={styles.reviewBadge}>{item.reviewCount} 题待复核</Text>
                ) : null}
              </View>
            </View>
          ))
        )}
      </View>
    </View>
  )
}

export default RecordsPage
