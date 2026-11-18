import { View, Text } from '@tarojs/components'
import styles from './index.module.scss'

interface EmptyStateProps {
  text: string
  hint?: string
}

export default function EmptyState({ text, hint }: EmptyStateProps) {
  return (
    <View className={styles.wrapper}>
      <View className={styles.circle}>
        <Text className={styles.mark}>···</Text>
      </View>
      <Text className={styles.text}>{text}</Text>
      {hint ? <Text className={styles.hint}>{hint}</Text> : null}
    </View>
  )
}
