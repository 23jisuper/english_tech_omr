import React, { useCallback, useEffect, useState } from 'react'
import { View, Text, ScrollView, Input, Image } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import classnames from 'classnames'
import styles from './index.module.scss'
import { callFunction } from '@/services/cloud'
import { Answer, Submission } from '@/types'
import StatusTag from '@/components/StatusTag'
import EmptyState from '@/components/EmptyState'
import { questionTypeLabel, formatDateTime } from '@/utils/format'

interface ReviewPayload {
  submissionId: string
  answerId: string
  studentAnswer?: string
  score?: number
  reviewed?: boolean
}

function SubmissionDetailPage() {
  const router = useRouter()
  const submissionId = router.params.id || ''
  const [submission, setSubmission] = useState<Submission | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [savingId, setSavingId] = useState('')
  const [finalizing, setFinalizing] = useState(false)

  const load = useCallback(() => {
    if (!submissionId) return
    callFunction<Submission>('getSubmission', { submissionId })
      .then(setSubmission)
      .catch(err => console.error('[SubmissionDetail] getSubmission failed:', err))
  }, [submissionId])

  useEffect(() => {
    load()
  }, [load])

  const reviewAnswer = async (payload: ReviewPayload, successTip: string) => {
    try {
      const updated = await callFunction<Submission>('reviewAnswer', payload)
      setSubmission(updated)
      Taro.showToast({ title: successTip, icon: 'success' })
    } catch (err) {
      console.error('[SubmissionDetail] reviewAnswer failed:', err)
      Taro.showToast({ title: (err as Error).message || '保存失败', icon: 'none' })
    }
  }

  const saveDraft = (answer: Answer) => {
    const raw = (drafts[answer.id] || '').trim()
    if (!raw) {
      Taro.showToast({ title: answer.type === 'essay' ? '请输入作文得分' : '请输入学生答案', icon: 'none' })
      return
    }
    if (answer.type === 'essay') {
      const score = Number(raw)
      if (Number.isNaN(score) || score < 0 || score > answer.maxScore) {
        Taro.showToast({ title: `得分需在 0 ~ ${answer.maxScore} 之间`, icon: 'none' })
        return
      }
      setSavingId(answer.id)
      reviewAnswer({ submissionId, answerId: answer.id, score, reviewed: true }, '已复核')
        .finally(() => setSavingId(''))
    } else {
      setSavingId(answer.id)
      reviewAnswer({ submissionId, answerId: answer.id, studentAnswer: raw, reviewed: true }, '已复核')
        .finally(() => setSavingId(''))
    }
    setDrafts(prev => ({ ...prev, [answer.id]: '' }))
  }

  const toggleReviewed = (answer: Answer) => {
    setSavingId(answer.id)
    reviewAnswer({ submissionId, answerId: answer.id, reviewed: !answer.reviewed },
      answer.reviewed ? '已恢复待复核' : '已标记复核')
      .finally(() => setSavingId(''))
  }

  const finalize = async () => {
    if (!submission || finalizing) return
    setFinalizing(true)
    try {
      const updated = await callFunction<Submission>('finalizeSubmission', { submissionId })
      setSubmission(updated)
      Taro.showToast({ title: '成绩已发布', icon: 'success' })
    } catch (err) {
      console.error('[SubmissionDetail] finalize failed:', err)
      Taro.showToast({ title: (err as Error).message || '操作失败', icon: 'none' })
    } finally {
      setFinalizing(false)
    }
  }

  if (!submission) {
    return (
      <View className={styles.page}>
        <EmptyState text='加载中…' hint='正在获取批改详情' />
      </View>
    )
  }

  const totalQuestions = submission.answers.length
  const reviewedCount = submission.answers.filter(a => a.reviewed).length
  const progress = totalQuestions > 0 ? Math.round((reviewedCount / totalQuestions) * 100) : 0
  const canFinalize = submission.status === 'reviewing' && submission.reviewCount === 0

  return (
    <View className={styles.page}>
      <View className={styles.headerCard}>
        <View className={styles.headerTop}>
          <Text className={styles.headerStudent}>{submission.studentName}</Text>
          <StatusTag status={submission.status} />
        </View>
        <Text className={styles.headerExam}>
          {submission.examName} · {formatDateTime(submission.createdAt)}
        </Text>
        <View className={styles.scoreRow}>
          <Text className={styles.scoreValue}>{submission.score}</Text>
          <Text className={styles.scoreTotal}>/ {submission.totalScore} 分</Text>
        </View>
        <View className={styles.progressWrap}>
          <View className={styles.progressTrack}>
            <View className={styles.progressFill} style={{ width: `${progress}%` }} />
          </View>
          <Text className={styles.progressText}>
            已复核 {reviewedCount}/{totalQuestions} 题
            {submission.reviewCount > 0 ? `，${submission.reviewCount} 题待复核` : '，全部复核完成'}
          </Text>
        </View>
      </View>

      {submission.imageUrls.length > 0 ? (
        <View className={styles.imageCard}>
          <ScrollView scrollX className={styles.imageScroll} enhanced showScrollbar={false}>
            <View className={styles.imageRow}>
              {submission.imageUrls.map((src, index) => (
                <View key={`${src}-${index}`} className={styles.imageItem}>
                  <Image
                    className={styles.imagePic}
                    src={src}
                    mode='aspectFill'
                    onError={() => console.error('[SubmissionDetail] image load failed:', src)}
                  />
                  <Text className={styles.imagePageTag}>第 {index + 1} 页</Text>
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      ) : null}

      <Text className={styles.sectionTitle}>逐题复核</Text>
      {submission.answers.map(answer => (
        <View key={answer.id} className={styles.answerCard}>
          <View className={styles.answerHeader}>
            <Text className={styles.answerNumber}>第 {answer.number} 题</Text>
            <Text className={styles.answerSection}>{answer.section}</Text>
            <Text className={styles.answerType}>{questionTypeLabel(answer.type)}</Text>
            <View className={styles.answerScore}>
              {answer.score}
              <Text className={styles.answerScoreMax}>/{answer.maxScore}</Text>
            </View>
          </View>
          <View className={styles.answerBody}>
            {answer.type !== 'essay' ? (
              <View className={styles.answerRow}>
                <Text className={styles.answerLabel}>学生答案</Text>
                <Text className={classnames(styles.answerValue, answer.score === 0 && styles.answerValueWrong)}>
                  {answer.studentAnswer || '（未识别）'}
                </Text>
              </View>
            ) : null}
            {answer.type === 'essay' ? (
              <View className={styles.answerRow}>
                <Text className={styles.answerLabel}>作文内容</Text>
                <Text className={styles.answerValue}>{answer.studentAnswer || '（未识别）'}</Text>
              </View>
            ) : null}
            {answer.type === 'essay' || answer.type === 'fill' ? (
              <View className={styles.answerRow}>
                <Text className={styles.answerLabel}>参考答案</Text>
                <Text className={styles.answerValue}>{answer.correctAnswer}</Text>
              </View>
            ) : null}
            {answer.feedback ? <Text className={styles.feedback}>{answer.feedback}</Text> : null}
          </View>

          {submission.status === 'reviewing' && !(answer.reviewed && answer.type === 'essay' && !answer.needsReview) ? (
            <View className={styles.reviewActions}>
              <Input
                className={styles.reviewInput}
                type={answer.type === 'essay' ? 'digit' : 'text'}
                placeholder={
                  answer.type === 'essay'
                    ? `输入作文得分（0~${answer.maxScore}）`
                    : answer.needsReview
                      ? '输入正确答案后保存复核'
                      : `当前答案：${answer.studentAnswer || '（未识别）'}`
                }
                value={drafts[answer.id] || ''}
                onInput={e => setDrafts(prev => ({ ...prev, [answer.id]: e.detail.value }))}
              />
              <View
                className={classnames(styles.saveButton, savingId === answer.id && styles.saveButtonDone)}
                onClick={() => saveDraft(answer)}
              >
                <Text>{savingId === answer.id ? '保存中…' : '保存复核'}</Text>
              </View>
            </View>
          ) : null}

          {submission.status === 'reviewing' ? (
            <View className={styles.reviewActions}>
              <View
                className={classnames(styles.saveButton, answer.reviewed && styles.saveButtonDone)}
                onClick={() => toggleReviewed(answer)}
              >
                <Text>{answer.reviewed ? '恢复待复核' : '标记已复核'}</Text>
              </View>
              {answer.reviewed ? (
                <Text className={styles.reviewedFlag}>已复核</Text>
              ) : answer.needsReview ? (
                <Text className={classnames(styles.reviewedFlag, styles.answerValueWrong)}>待复核</Text>
              ) : null}
            </View>
          ) : null}
        </View>
      ))}

      <View className={styles.footer}>
        {submission.status === 'completed' ? (
          <View className={styles.completedTip}>
            <Text>成绩已发布</Text>
          </View>
        ) : (
          <View
            className={classnames(styles.footerButton, !canFinalize && styles.footerButtonDisabled)}
            onClick={finalize}
          >
            <Text>{canFinalize ? '发布成绩' : `还有 ${submission.reviewCount} 题待复核`}</Text>
          </View>
        )}
      </View>
    </View>
  )
}

export default SubmissionDetailPage
