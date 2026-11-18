import { View, Text } from '@tarojs/components'
import styles from './index.module.scss'

function SettingsPage() {
  return (
    <View className={styles.page}>
      <View className={styles.card}>
        <Text className={styles.title}>设置功能</Text>
        <Text className={styles.hint}>功能正在开发中，敬请期待…{'\n'}AI 模型与提示词配置请在 PC 端「设置」页完成</Text>
      </View>
    </View>
  )
}

export default SettingsPage
