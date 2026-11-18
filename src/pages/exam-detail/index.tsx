import React, { useEffect, useState } from 'react'
import { View, Text } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import styles from './index.module.scss'
import { callFunction } from '@/services/cloud'
import { Exam } from '@/types'
import EmptyState from '@/components/EmptyState'
import { questionTypeLabel } from '@/utils/format'

function ExamDetailPage() {
  const router = useRouter()
  const examId = router.params.id || ''
  const [exam, setExam] = useState<Exam | null>(null)

  useEffect(() => {
    if (!examId) return
    callFunction<Exam>('getExam', { examId })
      .then(setExam)
      .catch(err => console.error('[ExamDetail] getExam failed:', err))
  }, [examId])

  if (!exam) {
    return (
      <View className={styles.page}>
        <EmptyState text='加载中…' hint='正在获取试卷信息' />
      </View>
    )
  }

  return (
    <View className={styles.page}>
      <View className={styles.infoCard}>
        <Text className={styles.examName}>{exam.name}</Text>
        {exam.description ? <Text className={styles.examDesc}>{exam.description}</Text> : null}
        {exam.rubric ? <Text className={styles.rubric}>评分标准：{exam.rubric}</Text> : null}
      </View>

      {exam.questions && exam.questions.length > 0 ? (
        exam.questions.map(q => (
          <View key={q.id} className={styles.questionCard}>
            <View className={styles.questionNumber}>
              <Text>{q.number}</Text>
            </View>
            <View className={styles.questionBody}>
              <View className={styles.questionTop}>
                <Text className={styles.questionSection}>{q.section}</Text>
                <Text className={styles.questionType}>{questionTypeLabel(q.type)}</Text>
                <Text className={styles.questionScore}>{q.score} 分</Text>
              </View>
              <Text className={styles.questionAnswer}>
                {q.type === 'essay'
                  ? 'AI 评分，无标准答案'
                  : `参考答案：${q.correctAnswer || '—'}`}
              </Text>
            </View>
          </View>
        ))
      ) : (
        <EmptyState text='该试卷暂无题目' />
      )}
    </View>
  )
}

export default ExamDetailPage
