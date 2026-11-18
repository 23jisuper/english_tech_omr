import { Text } from '@tarojs/components'
import classnames from 'classnames'
import { SubmissionStatus } from '@/types'
import styles from './index.module.scss'

interface StatusTagProps {
  status: SubmissionStatus | string
}

export default function StatusTag({ status }: StatusTagProps) {
  return (
    <Text className={classnames(styles.tag, status === 'completed' ? styles.completed : styles.reviewing)}>
      {status === 'completed' ? '已完成' : '批改中'}
    </Text>
  )
}
