import React, { useEffect, useState } from 'react'
import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import styles from './index.module.scss'
import { callFunction } from '@/services/cloud'
import { Exam } from '@/types'
import EmptyState from '@/components/EmptyState'
import { formatFullDate } from '@/utils/format'

function ExamsPage() {
  const [exams, setExams] = useState<Exam[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    callFunction<Exam[]>('listExams')
      .then(setExams)
      .catch(err => console.error('[Exams] listExams failed:', err))
      .finally(() => setLoading(false))
  }, [])

  const handleExamTap = (exam: Exam) => {
    Taro.navigateTo({ url: `/pages/exam-detail/index?id=${exam.id}` })
  }

  const handleCreate = () => {
    Taro.navigateTo({ url: '/pages/create-exam/index' })
  }

  return (
    <View className={styles.page}>
      {!loading && exams.length === 0 ? (
        <EmptyState text='暂无试卷' hint='点击下方按钮创建第一份试卷' />
      ) : (
        exams.map(exam => (
          <View key={exam.id} className={styles.examCard} onClick={() => handleExamTap(exam)}>
            <Text className={styles.examName}>{exam.name}</Text>
            {exam.description ? <Text className={styles.examDesc}>{exam.description}</Text> : null}
            <View className={styles.examMeta}>
              <View className={styles.metaItem}>
                <Text className={styles.metaValue}>{exam.questionCount}</Text>
                <Text className={styles.metaLabel}>题目数</Text>
              </View>
              <View className={styles.metaItem}>
                <Text className={styles.metaValue}>{exam.totalScore}</Text>
                <Text className={styles.metaLabel}>总分</Text>
              </View>
              <View className={styles.metaItem}>
                <Text className={styles.metaValue}>{exam.submissionCount}</Text>
                <Text className={styles.metaLabel}>已批改</Text>
              </View>
            </View>
          </View>
        ))
      )}

      <View className={styles.footer}>
        <View className={styles.footerButton} onClick={handleCreate}>
          <Text>新建试卷</Text>
        </View>
      </View>
    </View>
  )
}

export default ExamsPage
