import { View, Text } from '@tarojs/components'
import styles from './index.module.scss'

function SheetsPage() {
  return (
    <View className={styles.page}>
      <View className={styles.card}>
        <Text className={styles.title}>答题卡管理功能</Text>
        <Text className={styles.hint}>功能正在开发中，敬请期待…{'\n'}模板选择与坐标标定请在 PC 端完成，小程序端批改时自动使用当前模板</Text>
      </View>
    </View>
  )
}

export default SheetsPage
