import React, { useCallback, useEffect, useState } from 'react'
import { View, Text, ScrollView, Input, Image } from '@tarojs/components'
import Taro from '@tarojs/taro'
import classnames from 'classnames'
import styles from './index.module.scss'
import { callFunction } from '@/services/cloud'
import { Exam } from '@/types'
import EmptyState from '@/components/EmptyState'

const MAX_PAGES = 5

function GradePage() {
  const [exams, setExams] = useState<Exam[]>([])
  const [examId, setExamId] = useState('')
  const [studentName, setStudentName] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    callFunction<Exam[]>('listExams')
      .then(list => setExams(list))
      .catch(err => console.error('[Grade] listExams failed:', err))
  }, [])

  const selectedExam = exams.find(e => e.id === examId)

  const chooseImage = () => {
    if (images.length >= MAX_PAGES) {
      Taro.showToast({ title: `最多上传 ${MAX_PAGES} 张图片`, icon: 'none' })
      return
    }
    Taro.chooseImage({
      count: MAX_PAGES - images.length,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera']
    })
      .then(res => {
        setImages(prev => [...prev, ...res.tempFilePaths].slice(0, MAX_PAGES))
        console.log('[Grade] images chosen:', res.tempFilePaths.length)
      })
      .catch(err => console.log('[Grade] chooseImage canceled:', err))
  }

  const removeImage = (index: number) => {
    setImages(prev => prev.filter((_, i) => i !== index))
  }

  const uploadImages = useCallback(async (): Promise<string[]> => {
    if (process.env.TARO_ENV !== 'weapp') {
      return images
    }
    const ids: string[] = []
    for (let i = 0; i < images.length; i += 1) {
      const ext = images[i].split('.').pop() || 'png'
      const cloudPath = `sheets/${Date.now()}_${i}.${ext}`
      const res = await Taro.cloud.uploadFile({ cloudPath, filePath: images[i] })
      ids.push(res.fileID)
    }
    console.log('[Grade] uploaded to cloud storage:', ids.length)
    return ids
  }, [images])

  const submit = async () => {
    if (submitting) return
    if (!examId) {
      Taro.showToast({ title: '请先选择试卷', icon: 'none' })
      return
    }
    if (!studentName.trim()) {
      Taro.showToast({ title: '请填写学生姓名', icon: 'none' })
      return
    }
    if (images.length === 0) {
      Taro.showToast({ title: '请至少上传一张答题卡图片', icon: 'none' })
      return
    }
    setSubmitting(true)
    try {
      const fileIds = await uploadImages()
      const submissionId = await callFunction<string>('createSubmission', {
        examId,
        studentName: studentName.trim(),
        images: fileIds
      })
      console.log('[Grade] submission created:', submissionId)
      Taro.showToast({ title: '提交成功', icon: 'success' })
      Taro.navigateTo({ url: `/pages/submission-detail/index?id=${submissionId}` })
      setImages([])
      setStudentName('')
    } catch (err) {
      console.error('[Grade] createSubmission failed:', err)
      Taro.showToast({ title: (err as Error).message || '提交失败，请重试', icon: 'none' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <View className={styles.page}>
      <View className={styles.sectionCard}>
        <View className={styles.sectionHeader}>
          <View className={styles.sectionStep}>
            <Text>1</Text>
          </View>
          <Text className={styles.sectionTitle}>选择试卷</Text>
        </View>
        {exams.length === 0 ? (
          <EmptyState text='暂无试卷' hint='请先在 PC 端或云控制台创建试卷' />
        ) : (
          <ScrollView scrollX className={styles.examScroll} enhanced showScrollbar={false}>
            <View className={styles.examRow}>
              {exams.map(exam => (
                <View
                  key={exam.id}
                  className={classnames(styles.examChip, exam.id === examId && styles.examChipActive)}
                  onClick={() => setExamId(exam.id)}
                >
                  <Text className={styles.examChipName}>{exam.name}</Text>
                  <Text className={styles.examChipMeta}>
                    {exam.questionCount} 题 / {exam.totalScore} 分
                  </Text>
                </View>
              ))}
            </View>
          </ScrollView>
        )}
        {selectedExam && selectedExam.rubric ? (
          <Text className={styles.photoTip}>评分标准：{selectedExam.rubric}</Text>
        ) : null}
      </View>

      <View className={styles.sectionCard}>
        <View className={styles.sectionHeader}>
          <View className={styles.sectionStep}>
            <Text>2</Text>
          </View>
          <Text className={styles.sectionTitle}>学生姓名</Text>
        </View>
        <Input
          className={styles.nameInput}
          placeholder='请输入学生姓名'
          placeholderClass='placeholder'
          value={studentName}
          maxlength={20}
          onInput={e => setStudentName(e.detail.value)}
        />
      </View>

      <View className={styles.sectionCard}>
        <View className={styles.sectionHeader}>
          <View className={styles.sectionStep}>
            <Text>3</Text>
          </View>
          <Text className={styles.sectionTitle}>上传答题卡（{images.length}/{MAX_PAGES}）</Text>
        </View>
        <View className={styles.photoGrid}>
          {images.map((src, index) => (
            <View key={`${src}-${index}`} className={styles.photoItem}>
              <Image className={styles.photoImage} src={src} mode='aspectFill' />
              <View className={styles.photoRemove} onClick={() => removeImage(index)}>
                <Text>×</Text>
              </View>
            </View>
          ))}
          {images.length < MAX_PAGES ? (
            <View className={styles.photoAdd} onClick={chooseImage}>
              <Text className={styles.photoAddIcon}>+</Text>
              <Text className={styles.photoAddText}>拍照/选图</Text>
            </View>
          ) : null}
        </View>
        <Text className={styles.photoTip}>支持 JPG / PNG，最多 {MAX_PAGES} 页，建议正对光线下清晰拍摄</Text>
      </View>

      <View className={styles.footer}>
        <View
          className={classnames(styles.submitButton, submitting && styles.submitButtonDisabled)}
          onClick={submit}
        >
          <Text>{submitting ? '提交中…' : selectedExam ? `批改「${selectedExam.name}」` : '提交批改'}</Text>
        </View>
      </View>
    </View>
  )
}

export default GradePage
