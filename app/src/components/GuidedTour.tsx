import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import type { View } from '@/types'

export interface TourStep {
  view: View
  target?: string
  title: string
  detail: string
  hint?: string
}

export const tourSteps: TourStep[] = [
  {
    view: 'upload',
    title: '欢迎使用英语智评',
    detail: '这是一个以本地 OMR 为核心的英语答题卡批改系统：四角定位、透视校正与逐题判读全部在本机完成，不联网、不需要扫描仪。',
    hint: '系统内置了一套演示数据，接下来用真实操作带你走完整个流程：标定模板 → 录入答案 → 上传批改 → 复核发布。',
  },
  {
    view: 'sheets',
    target: 'sheet-import',
    title: '第 1 步：导入答题卡模板',
    detail: '上传一张空白答题卡（PDF 或图片）。系统会自动寻找四角的黑色定位块，再通过连通域分析找出选项气泡，给出题号与坐标；校验通过后即可用于批改。',
    hint: '自动检测对卡型和拍摄角度比较敏感，识别不准很常见，这时需要手动标定。',
  },
  {
    view: 'sheets',
    target: 'sheet-list',
    title: '第 2 步：标定决定识别精度',
    detail: '点卡片上的「标定坐标」进入标定器：先依次点四个角的定位块，系统据此计算单应性矩阵，把模板坐标透视映射到每一张实拍照片；再用分块标定告诉系统题号范围、选项数、排布方向与行列数，点首题全部气泡加第 2 题的 A，即可按等间距推导整块题目的坐标。',
    hint: '标定偏一点，后面识别就偏一片。演示模板「英语标准答题卡（演示）」已标定好 66 道题，可直接使用。',
  },
  {
    view: 'exams',
    target: 'exam-create',
    title: '第 3 步：创建试卷并录入答案',
    detail: '创建试卷必须先绑定答题卡模板，系统据此知道有哪些题号、每题几个选项；随后逐题录入标准答案与分值。选择题的标准答案必须全部录满才能保存，否则缺答的题无法判分。',
    hint: '也可以导入 DOCX / TXT 答案自动解析。演示试卷「英语标准答题卡 · 演示试卷」已录好 66 题、每题 1 分。',
  },
  {
    view: 'upload',
    target: 'demo-bar',
    title: '第 4 步：下载演示答题卡',
    detail: '演示数据里附带一张已按演示试卷作答的答题卡照片，点「已填涂答题卡」保存到本地，接下来就用它跑一遍真实批改。',
  },
  {
    view: 'upload',
    target: 'upload-exam',
    title: '第 5 步：选择试卷与模板',
    detail: '「所属试卷」选演示试卷，模板选「英语标准答题卡（演示）」。试卷决定标准答案，模板决定坐标，两者的卡型必须一致，否则坐标对不上，会提示找不到定位块。',
  },
  {
    view: 'upload',
    target: 'upload-files',
    title: '第 6 步：上传答题卡',
    detail: '填一个学生姓名，把刚下载的图片拖入或点选上传；批量上传可按学生分文件夹整理，一次最多 6 页、单页不超过 15 MB。系统在后台线程池批改，页面实时显示进度。',
    hint: '拍摄尽量正对、光线均匀，四个角的定位块完整入镜，识别成功率最高。',
  },
  {
    view: 'results',
    target: 'result-list',
    title: '第 7 步：复核与发布成绩',
    detail: '批改完成后记录按试卷分组出现在这里。点进记录能看到每题判读的选项、置信度与逐选项得分；空答、多涂、浅涂以及置信度不足的题会标为待复核，需要对照原图逐题确认。',
    hint: '演示卡的第 6、68、73 题是空着的，会被判为待复核，正好可以体验复核流程。全部确认后发布成绩并导出 CSV。',
  },
  {
    view: 'results',
    title: '指引结束，开始第一次批改吧',
    detail: '这套指引随时可以从右上角「新手指引」重新打开；标定细节、调参方法与常见问题见项目 README。',
    hint: '想单独验证某张答题卡的识别效果，用「OMR 试验台」单张试读，可以直接看到定位结果与逐题得分。',
  },
]

const CARD_WIDTH = 340
const CARD_ESTIMATED_HEIGHT = 210
const GAP = 16

export default function GuidedTour({ index, onNext, onPrev, onClose }: { index: number; onNext: () => void; onPrev: () => void; onClose: () => void }) {
  const step = tourSteps[index]
  const [rect, setRect] = useState<DOMRect | null>(null)

  useEffect(() => {
    if (!step.target) { setRect(null); return }
    const selector = `[data-tour="${step.target}"]`
    let centered = false
    const update = () => {
      const element = document.querySelector<HTMLElement>(selector)
      if (!element) { setRect(null); return }
      if (!centered) {
        centered = true
        element.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
      setRect(element.getBoundingClientRect())
    }
    update()
    // 目标元素可能随数据异步渲染，定时跟踪位置直到卸载
    const timer = window.setInterval(update, 250)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [step.target])

  let cardStyle: CSSProperties
  if (rect) {
    const below = rect.bottom + GAP
    const top = below + CARD_ESTIMATED_HEIGHT > window.innerHeight - GAP
      ? Math.max(GAP, rect.top - CARD_ESTIMATED_HEIGHT - GAP)
      : below
    const left = Math.min(Math.max(GAP, rect.left + rect.width / 2 - CARD_WIDTH / 2), window.innerWidth - CARD_WIDTH - GAP)
    cardStyle = { top, left, width: CARD_WIDTH }
  } else {
    cardStyle = { top: '50%', left: '50%', width: CARD_WIDTH, transform: 'translate(-50%, -50%)' }
  }

  return (
    <>
      {rect
        ? <div
            className="pointer-events-none fixed z-40 rounded-lg ring-2 ring-dai transition-all duration-200"
            style={{ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12, boxShadow: '0 0 0 9999px rgba(24, 20, 18, 0.45)' }}
          />
        : <div className="pointer-events-none fixed inset-0 z-40 bg-black/40" />}
      <div role="dialog" aria-label="新手指引" className="fixed z-50 rounded-lg border border-line bg-paper-raised p-4 shadow-xl" style={cardStyle}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium tracking-wide text-ink-3">第 {index + 1} / {tourSteps.length} 步</p>
            <p className="mt-1 text-[14px] font-semibold text-ink">{step.title}</p>
          </div>
          <button onClick={onClose} aria-label="关闭指引" className="rounded-md p-1 text-ink-3 transition-colors hover:bg-paper-sunken hover:text-ink"><X size={15} /></button>
        </div>
        <p className="mt-2 text-xs leading-5 text-ink-2">{step.detail}</p>
        {step.hint && <p className="mt-2 rounded-md bg-paper-sunken px-3 py-2 text-[11px] leading-4 text-ink-2">{step.hint}</p>}
        <div className="mt-3 flex items-center justify-between">
          <button onClick={onClose} className="text-[11px] text-ink-3 transition-colors hover:text-ink">跳过指引</button>
          <div className="flex items-center gap-2">
            {index > 0 && <button onClick={onPrev} className="inline-flex h-8 items-center gap-1 rounded-md border border-line px-2.5 text-xs text-ink-2 transition-colors hover:text-ink"><ArrowLeft size={12} />上一步</button>}
            <button onClick={onNext} className="inline-flex h-8 items-center gap-1 rounded-md bg-dai px-3 text-xs font-medium text-paper-raised transition-colors hover:bg-dai-hover">
              {index === tourSteps.length - 1 ? '开始使用' : '下一步'}<ArrowRight size={12} />
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
