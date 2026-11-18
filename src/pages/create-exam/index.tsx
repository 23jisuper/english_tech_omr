import { View, Text } from '@tarojs/components'
import styles from './index.module.scss'

function CreateExamPage() {
  return (
    <View className={styles.page}>
      <View className={styles.card}>
        <Text className={styles.title}>新建试卷功能</Text>
        <Text className={styles.hint}>功能正在开发中，敬请期待…{'\n'}当前可先在 PC 端创建试卷，小程序端可直接使用</Text>
      </View>
    </View>
  )
}

export default CreateExamPage
