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
    detail: '这是一个以本地 OMR 为核心的答题卡批改系统：选择题的定位、校正与判读全部在本机完成，不需要联网，也不需要扫描仪。',
    hint: '接下来会带你走一遍完整流程：导入模板 → 创建试卷 → 上传批改 → 复核 → 发布成绩。',
  },
  {
    view: 'sheets',
    target: 'sheet-import',
    title: '第 1 步：导入答题卡模板',
    detail: '在这里上传一张空白答题卡，系统会自动识别四角定位块与选项题组，识别通过后即可用于批改。',
    hint: '如果自动识别不准，点模板卡片上的「标定坐标」，手动框选四角并点选每个选项气泡。',
  },
  {
    view: 'exams',
    target: 'exam-create',
    title: '第 2 步：创建试卷并录入答案',
    detail: '点「创建试卷」，先选择上一步的答题卡模板，题号与选项数会按模板自动生成，再逐题填标准答案与分值。',
    hint: '选择题必须全部录入标准答案才能保存；主观题可以留空，之后人工录分。',
  },
  {
    view: 'upload',
    target: 'upload-exam',
    title: '第 3 步：选择试卷与模板',
    detail: '批改前先确认试卷，以及它绑定的答题卡模板。两者的模板必须一致，否则坐标对不上。',
  },
  {
    view: 'upload',
    target: 'upload-files',
    title: '第 4 步：上传学生答题卡',
    detail: '「单个上传」一次批改一位学生，「批量上传」可直接拖入按学生分好的文件夹；每位学生最多 6 页、单页不超过 15 MB。',
    hint: '拍摄时尽量正对、光线均匀，四个角的定位块完整入镜，识别成功率最高。',
  },
  {
    view: 'results',
    target: 'result-list',
    title: '第 5 步：复核并发布成绩',
    detail: '批改完成后记录会归档到这里。空答、多涂、浅涂会标为待复核，点进记录即可在原图上逐题核对、改答案改分，确认后发布成绩并导出 CSV。',
  },
  {
    view: 'results',
    title: '指引结束，开始第一次批改吧',
    detail: '这七步随时可以从右上角「新手指引」重新打开；更完整的说明与调参方法见项目 README。',
    hint: '建议先用「OMR 试验台」拿一张真实答题卡试读，确认定位与判读效果后再批量上传。',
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
