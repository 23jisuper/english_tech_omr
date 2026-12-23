import type { View } from '@/types'

export type ErrorGuide = {
  title: string
  detail: string
  hints: string[]
  actions?: { label: string; view: View }[]
}

export function explainError(raw: string): ErrorGuide | null {
  const message = (raw || '').trim()
  if (!message) return null

  if (/四角|定位块|定位标/.test(message)) {
    return {
      title: '无法定位答题卡四角',
      detail: '系统需要先在这张图片上找到四个角标，才能把模板坐标对齐到卷面，因此四角未识别时无法继续。',
      hints: [
        '确认上方选择的「答题卡模板」与上传的答题卡是同一张（模板选错最常见）',
        '答题卡四个角的黑色定位块需完整、清晰入镜，不要裁掉边角',
        '尽量正对答题卡拍摄，避免强阴影、反光或过度倾斜',
        '若这是刚导入的新样式答题卡，请到「答题卡管理」检查四角标定位置',
      ],
      actions: [
        { label: '前往答题卡管理', view: 'sheets' },
        { label: '在 OMR 试验台试读', view: 'omr' },
      ],
    }
  }
  if (/分辨率过低/.test(message)) {
    return {
      title: '图片分辨率过低',
      detail: '上传的答题卡图片尺寸太小，无法稳定识别填涂选项。',
      hints: [
        '请重新拍摄或扫描，保证短边不少于 500 像素',
        '避免截图缩放后再上传，直接使用原图',
      ],
    }
  }
  if (/竖版/.test(message)) {
    return {
      title: '图片方向不正确',
      detail: '答题卡需为竖向图片（高大于宽）。',
      hints: ['请将图片旋转为竖向后再重新上传'],
    }
  }
  if (/尚未标定|未标定|未完成坐标标定|未指定答题卡模板|模板不支持/.test(message)) {
    return {
      title: '答题卡模板尚未就绪',
      detail: '当前选中的模板缺少坐标标定，或与试卷题号不匹配，无法用于 OMR 识别。',
      hints: [
        '请到「答题卡管理」选择该模板并完成四角与选项坐标标定',
        '或改选其他已完成标定的模板',
      ],
      actions: [{ label: '前往答题卡管理', view: 'sheets' }],
    }
  }
  return null
}
