import { useCallback, useEffect, useState, type MouseEvent } from 'react'
import { Check, CircleDot, Columns3, Copy, Loader2, RotateCcw, Trash2, Wand2, X } from 'lucide-react'
import { api } from '@/lib/api'
import { AuthImage } from '@/components/SubmissionPages'
import type { CalibrationBubble, SheetCalibration, SheetTemplate } from '@/types'

const OPTION_LETTERS = 'ABCDEFG'
const DEFAULT_BUBBLE_WIDTH = 24
const WIDTH_RATIO = 0.78 // 相邻气泡间距 → 印刷框宽的估计比例
const HEIGHT_RATIO = 0.56

interface Props {
  sheet: SheetTemplate
  onClose: () => void
  onSaved: (sheet: SheetTemplate) => void
}

type Point = { x: number; y: number }

/** 把图片点击位置换算为模板页面自然坐标。 */
function pagePoint(event: MouseEvent<HTMLImageElement>, natural: { width: number; height: number }): Point {
  const rect = event.currentTarget.getBoundingClientRect()
  return {
    x: Math.round((event.clientX - rect.left) * (natural.width / rect.width)),
    y: Math.round((event.clientY - rect.top) * (natural.height / rect.height)),
  }
}

export default function SheetCalibrator({ sheet, onClose, onSaved }: Props) {
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [anchors, setAnchors] = useState<(Point | null)[]>([null, null, null, null])
  const [questions, setQuestions] = useState<Record<string, CalibrationBubble[]>>({})
  const [currentNumber, setCurrentNumber] = useState('1')
  const [optionCount, setOptionCount] = useState(4)
  const [pending, setPending] = useState<Point[]>([]) // 当前题已采集的气泡中心
  const [saving, setSaving] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // 载入已有标定数据（编辑场景）
  useEffect(() => {
    api.getCalibration(sheet.id).then(existing => {
      if (!existing) return
      setAnchors(existing.anchors.map(([x, y]) => ({ x, y })))
      setQuestions(Object.fromEntries(Object.entries(existing.questions).map(([number, item]) => [number, item.bubbles])))
      setNotice('已载入现有标定数据，可继续修改后保存')
    }).catch(() => undefined)
  }, [sheet.id])

  const anchorsDone = anchors.every(Boolean)
  const currentQuestion = questions[currentNumber]
  const collecting = pending.length > 0 && pending.length < optionCount

  const handleClick = (event: MouseEvent<HTMLImageElement>) => {
    if (!natural) return
    event.preventDefault()
    const point = pagePoint(event, natural)
    setError('')
    // 阶段一：依次点击 4 个定位标（左上 → 右上 → 左下 → 右下）
    const nextEmpty = anchors.findIndex(anchor => anchor === null)
    if (nextEmpty !== -1) {
      setAnchors(prev => prev.map((anchor, index) => (index === nextEmpty ? point : anchor)))
      return
    }
    // 阶段二：采集当前题的选项气泡中心
    if (pending.length >= optionCount) return
    const centers = [...pending, point]
    setPending(centers)
    if (centers.length === optionCount) {
      const first = centers[0]
      const last = centers[centers.length - 1]
      const spacing = optionCount > 1 ? (last.x - first.x) / (optionCount - 1) : DEFAULT_BUBBLE_WIDTH
      const width = Math.max(8, Math.abs(spacing) * WIDTH_RATIO)
      const height = width * HEIGHT_RATIO
      const bubbles: CalibrationBubble[] = centers.map((center, index) => ({
        option: OPTION_LETTERS[index],
        x: Math.round(center.x), y: Math.round(center.y),
        width: Math.round(width), height: Math.round(height),
      }))
      setQuestions(prev => ({ ...prev, [currentNumber]: bubbles }))
      setPending([])
    }
  }

  /** 自动检测版式：定位标 + 气泡题组一键生成，教师核对题号映射后保存。 */
  const autoDetect = async () => {
    setDetecting(true); setError('')
    try {
      const start = Number(window.prompt(`自动检测模板中的选项气泡网格。\n检测到题组后将按阅读顺序从起始题号开始编号。\n起始题号：`, currentNumber || '1') ?? '')
      if (!Number.isInteger(start) || start < 1) { setError('起始题号必须是正整数'); return }
      const result = await api.autoDetectSheet(sheet.id)
      setAnchors(result.anchors.map(([x, y]) => ({ x, y })))
      setQuestions(Object.fromEntries(result.questions.map((item, index) => [String(start + index), item.bubbles])))
      setPending([])
      setNotice(`自动检测完成：定位标 4/4，共 ${result.questions.length} 个题组（第 ${start}~${start + result.questions.length - 1} 题）。请放大核对气泡位置与题号，个别错位可删除该题后手动补标。`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '自动检测失败')
    } finally {
      setDetecting(false)
    }
  }

  const removeQuestion = useCallback((number: string) => {
    setQuestions(prev => {
      const next = { ...prev }
      delete next[number]
      return next
    })
  }, [])

  const resetAll = () => {
    setAnchors([null, null, null, null])
    setQuestions({})
    setPending([])
    setNotice('')
    setError('')
  }

  /** 批量生成：以 sourceNumber 题为模板，向下复制 count 题（题号 +1，y 依次加 rowSpacing）。 */
  const replicate = () => {
    const source = questions[currentNumber]
    if (!source) {
      setError('请先标定源题目（当前题号对应的气泡）')
      return
    }
    const below = questions[String(Number(currentNumber) + 1)]
    const defaultSpacing = below ? below[0].y - source[0].y : 21
    const input = window.prompt(
      `从第 ${currentNumber} 题向下复制生成题目。\n行距（相邻题气泡 y 的间距，像素）：`,
      String(Math.round(defaultSpacing)) || '21',
    )
    if (input === null) return
    const rowSpacing = Number(input)
    if (!Number.isFinite(rowSpacing) || rowSpacing <= 0) {
      setError('行距必须是正数')
      return
    }
    const count = Number(window.prompt('生成题数：', '5') ?? '')
    if (!Number.isInteger(count) || count < 1 || count > 60) {
      setError('生成题数必须是 1~60 的整数')
      return
    }
    setQuestions(prev => {
      const next = { ...prev }
      for (let index = 1; index <= count; index++) {
        const number = String(Number(currentNumber) + index)
        next[number] = source.map(bubble => ({ ...bubble, y: Math.round(bubble.y + rowSpacing * index) }))
      }
      return next
    })
    setNotice(`已生成第 ${Number(currentNumber) + 1} ~ ${Number(currentNumber) + count} 题，请核对位置`)
  }

  /** 批量生成右侧列：把当前题号向下连续的一列题目按列距横向复制（题号同步递增）。 */
  const replicateColumns = () => {
    const source = questions[currentNumber]
    if (!source) {
      setError('请先标定源列的题目（当前题号及其下方的连续题号）')
      return
    }
    const sourceNumbers: string[] = []
    let probe = Number(currentNumber)
    while (questions[String(probe)]) { sourceNumbers.push(String(probe)); probe++ }
    if (sourceNumbers.length < 2) {
      setError('源列至少需要两道已标定的连续题号（先用「批量生成下方题目」生成一列）')
      return
    }
    const colCount = Number(window.prompt('向右复制几列？', '3') ?? '')
    if (!Number.isInteger(colCount) || colCount < 1 || colCount > 10) {
      setError('列数必须是 1~10 的整数')
      return
    }
    const reference = questions[sourceNumbers[1]]
    const defaultPitch = Math.round(Math.abs(reference[0].x - source[0].x)) || 155
    const colPitch = Number(window.prompt('列距（相邻列同一气泡 x 的间距，像素）：', String(defaultPitch)) ?? '')
    if (!Number.isFinite(colPitch) || colPitch <= 0) {
      setError('列距必须是正数')
      return
    }
    const numberStep = Number(window.prompt(`每列题号增加多少？（源列 ${sourceNumbers[0]}~${sourceNumbers[sourceNumbers.length - 1]}）`, String(sourceNumbers.length)) ?? '')
    if (!Number.isInteger(numberStep) || numberStep < 1) {
      setError('题号步进必须是正整数')
      return
    }
    setQuestions(prev => {
      const next = { ...prev }
      for (let column = 1; column <= colCount; column++) {
        for (const srcNumber of sourceNumbers) {
          const number = String(Number(srcNumber) + numberStep * column)
          next[number] = prev[srcNumber].map(bubble => ({ ...bubble, x: Math.round(bubble.x + colPitch * column) }))
        }
      }
      return next
    })
    const lastStart = Number(currentNumber) + numberStep * colCount
    setNotice(`已生成 ${colCount} 列题目（末列 ${lastStart}~${lastStart + sourceNumbers.length - 1}），请核对位置`)
  }

  const save = async () => {
    if (!anchorsDone) {
      setError('请先依次点击 4 个定位标（左上 → 右上 → 左下 → 右下）')
      return
    }
    if (!Object.keys(questions).length) {
      setError('请至少标定一道选择题的选项气泡')
      return
    }
    if (collecting) {
      setError('当前题目尚未采集完整，请继续点击或撤销')
      return
    }
    setSaving(true)
    setError('')
    try {
      const spec: SheetCalibration = {
        anchors: anchors.map(anchor => [anchor!.x, anchor!.y] as [number, number]),
        questions: Object.fromEntries(Object.entries(questions).map(([number, bubbles]) => [number, { bubbles }])),
      }
      const saved = await api.saveCalibration(sheet.id, spec)
      onSaved(saved)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请稍后重试')
    } finally {
      setSaving(false)
    }
  }

  const questionNumbers = Object.keys(questions).map(Number).sort((a, b) => a - b)
  const anchorLabels = ['左上', '右上', '左下', '右下']

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/60 backdrop-blur-sm">
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* 左侧：标定画布 */}
        <div className="relative flex min-h-0 flex-1 flex-col bg-slate-100 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">坐标标定 · {sheet.name}</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {anchorsDone
                  ? collecting
                    ? `第 ${currentNumber} 题：点击第 ${pending.length + 1}/${optionCount} 个选项气泡（${OPTION_LETTERS[pending.length]}）`
                    : '点击图片采集当前题号的首个选项气泡；整题点完自动记录'
                  : `请点击第 ${anchors.filter(Boolean).length + 1}/4 个定位标：${anchorLabels[anchors.filter(Boolean).length]}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={autoDetect}
                disabled={detecting}
                className="flex items-center gap-1.5 rounded-lg bg-[#b2556e] px-3 py-1.5 text-[11px] font-medium text-white transition hover:bg-[#9c4860] disabled:opacity-60"
              >
                {detecting ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
                {detecting ? '检测中…' : '自动检测版式'}
              </button>
              <button onClick={() => setZoom(value => (value === 1 ? 2 : 1))} className="rounded-lg bg-white px-3 py-1.5 text-[11px] text-slate-600 ring-1 ring-slate-900/[0.08] hover:text-slate-900">
                {zoom === 1 ? '放大 2×' : '缩小 1×'}
              </button>
              <button onClick={onClose} aria-label="关闭" className="rounded-lg bg-white p-2 text-slate-500 ring-1 ring-slate-900/[0.08] hover:text-slate-900"><X size={16} /></button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-auto rounded-xl bg-white p-3 ring-1 ring-slate-900/[0.06]">
            <div className="relative mx-auto" style={{ width: `${zoom * 100}%`, maxWidth: zoom === 1 ? 640 : 'none' }}>
              <AuthImage
                src={sheet.previewUrls[0]}
                alt={`${sheet.name} 标定`}
                onClick={handleClick}
                onLoaded={setNatural}
                className="block w-full cursor-crosshair select-none"
              />
              {/* 已定位标 */}
              {natural && anchors.map((anchor, index) => anchor && (
                <span key={index} className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sky-500 bg-sky-500/20" style={{ left: `${anchor.x / natural.width * 100}%`, top: `${anchor.y / natural.height * 100}%`, width: 14, height: 14 }} />
              ))}
              {/* 已标定气泡 */}
              {natural && questionNumbers.map(number => questions[String(number)].map(bubble => (
                <span
                  key={`${number}-${bubble.option}`}
                  title={`${number} ${bubble.option}`}
                  className="pointer-events-none absolute z-10 rounded-sm border border-emerald-500/80 bg-emerald-400/15"
                  style={{
                    left: `${(bubble.x - bubble.width / 2) / natural.width * 100}%`,
                    top: `${(bubble.y - bubble.height / 2) / natural.height * 100}%`,
                    width: `${bubble.width / natural.width * 100}%`,
                    height: `${bubble.height / natural.height * 100}%`,
                  }}
                />
              )))}
              {/* 采集中的气泡 */}
              {natural && pending.map((point, index) => (
                <span key={index} className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-500 bg-amber-400/30" style={{ left: `${point.x / natural.width * 100}%`, top: `${point.y / natural.height * 100}%`, width: 10, height: 10 }} />
              ))}
            </div>
          </div>
        </div>

        {/* 右侧：控制面板 */}
        <aside className="flex w-full shrink-0 flex-col gap-4 overflow-auto border-t border-slate-200 bg-white p-4 lg:w-80 lg:border-l lg:border-t-0">
          <div>
            <p className="text-[11px] font-medium text-slate-400">步骤 1 · 定位标</p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {anchors.map((anchor, index) => (
                <span key={index} className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] ring-1 ${anchor ? 'bg-sky-50 text-sky-700 ring-sky-200' : 'bg-slate-50 text-slate-400 ring-slate-200'}`}>
                  <CircleDot size={12} />{anchorLabels[index]}{anchor ? ` (${anchor.x}, ${anchor.y})` : ''}
                </span>
              ))}
            </div>
            {anchorsDone && (
              <button onClick={() => setAnchors([null, null, null, null])} className="mt-2 flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-500">
                <RotateCcw size={11} />重标定位标
              </button>
            )}
          </div>

          <div className="border-t border-slate-100 pt-3">
            <p className="text-[11px] font-medium text-slate-400">步骤 2 · 选项气泡</p>
            <div className="mt-2 flex items-center gap-2">
              <label className="text-xs text-slate-500">题号</label>
              <input
                value={currentNumber}
                onChange={event => { setCurrentNumber(event.target.value.replace(/\D/g, '')); setPending([]) }}
                inputMode="numeric"
                className="h-9 w-20 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-[#b2556e] focus:ring-4 focus:ring-[#b2556e]/10"
              />
              <label className="ml-2 text-xs text-slate-500">选项数</label>
              <select value={optionCount} onChange={event => { setOptionCount(Number(event.target.value)); setPending([]) }} className="h-9 rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-[#b2556e]">
                {[4, 5, 6, 7].map(count => <option key={count} value={count}>{count}</option>)}
              </select>
            </div>
            {currentQuestion && (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-600">
                <Check size={12} />第 {currentNumber} 题已标定 {currentQuestion.length} 个选项
                <button onClick={() => removeQuestion(currentNumber)} className="ml-1 text-slate-400 hover:text-rose-500">重标</button>
              </p>
            )}
            {collecting && (
              <p className="mt-2 text-[11px] text-amber-600">采集中：已点 {pending.length}/{optionCount}，继续点击剩余气泡</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={replicate} className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-[11px] text-slate-600 hover:bg-slate-200">
                <Copy size={12} />批量生成下方题目
              </button>
              <button onClick={replicateColumns} className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-[11px] text-slate-600 hover:bg-slate-200">
                <Columns3 size={12} />批量生成右侧列
              </button>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-slate-400">已标定 {questionNumbers.length} 题</p>
              {questionNumbers.length > 0 && (
                <button onClick={() => { if (window.confirm('清空全部标定数据？')) resetAll() }} className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-500"><Trash2 size={11} />清空</button>
              )}
            </div>
            <div className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-auto">
              {questionNumbers.map(number => (
                <button
                  key={number}
                  onClick={() => { setCurrentNumber(String(number)); setPending([]) }}
                  className={`rounded-md px-2 py-1 text-[11px] ring-1 ${String(number) === currentNumber ? 'bg-[#b2556e]/10 text-[#b2556e] ring-[#b2556e]/30' : 'bg-slate-50 text-slate-600 ring-slate-200 hover:ring-slate-300'}`}
                >
                  {number}
                </button>
              ))}
            </div>
          </div>

          {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-600">{error}</p>}
          {notice && !error && <p className="rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-700">{notice}</p>}

          <div className="mt-auto flex items-center gap-2 pt-2">
            <button
              onClick={save}
              disabled={saving}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#b2556e] text-sm font-medium text-white transition hover:bg-[#9c4860] disabled:opacity-60"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
              {saving ? '保存中…' : '保存标定'}
            </button>
            <button onClick={onClose} className="h-10 rounded-xl px-4 text-sm text-slate-500 ring-1 ring-slate-200 hover:text-slate-800">取消</button>
          </div>
          <p className="text-[10px] leading-relaxed text-slate-400">
            标定后该模板即可用于批改：选择题由本地 OMR 识别，填空与作文由 AI 识别。多页答题卡请确保选择题位于第 1 页。
          </p>
        </aside>
      </div>
    </div>
  )
}
