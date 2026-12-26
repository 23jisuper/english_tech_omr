﻿﻿﻿﻿﻿﻿﻿import { useEffect, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, CircleDot, Loader2, Lock, Plus, Redo2, RotateCcw, Trash2, Undo2, Wand2, X } from 'lucide-react'
import { api } from '@/lib/api'
import { AuthImage } from '@/components/SubmissionPages'
import type { CalibrationBubble, SheetCalibration, SheetTemplate } from '@/types'

const OPTION_LETTERS = 'ABCDEFG'
const WIDTH_RATIO = 0.78 // 相邻气泡间距 → 印刷框宽的估计比例
const HEIGHT_RATIO = 0.56
const MIN_PITCH = 4
const ANCHOR_LABELS = ['左上', '右上', '左下', '右下']

interface Props {
  sheet: SheetTemplate
  onClose: () => void
  onSaved: (sheet: SheetTemplate) => void
}

type Point = { x: number; y: number }
type Direction = 'column' | 'row'
type BlockMode = 'grid' | 'manual'

interface BlockDraft {
  id: string
  mode: BlockMode
  range: string
  optionCount: number
  direction: Direction
  rows: number
  cols: number
  baseBubbles: Point[]
  lineRef: Point | null
  nextLineRef: Point | null
  manualIndex: number
  generatedNumbers: number[]
  completed: boolean
}

interface PageState {
  anchors: (Point | null)[]
  anchorClicks: Point[]
  questions: Record<string, CalibrationBubble[]>
  blocks: BlockDraft[]
}

interface EditorState {
  pages: Record<number, PageState>
  past: Record<number, PageState>[]
  future: Record<number, PageState>[]
}

const newPage = (): PageState => ({ anchors: [null, null, null, null], anchorClicks: [], questions: {}, blocks: [] })

function pagePoint(event: MouseEvent<HTMLImageElement>, natural: { width: number; height: number }): Point {
  const rect = event.currentTarget.getBoundingClientRect()
  return {
    x: Math.round((event.clientX - rect.left) * (natural.width / rect.width)),
    y: Math.round((event.clientY - rect.top) * (natural.height / rect.height)),
  }
}

function parseNumberSequence(text: string): number[] {
  const numbers: number[] = []
  for (const part of text.split(/[,，\s]+/).filter(Boolean)) {
    const match = part.match(/^(\d+)(?:\s*[-–~]\s*(\d+))?$/)
    if (!match) throw new Error(`无法解析题号片段：${part}`)
    const start = Number(match[1])
    const end = match[2] ? Number(match[2]) : start
    if (start < 1 || end < start) throw new Error(`题号区间无效：${part}`)
    for (let number = start; number <= end; number += 1) numbers.push(number)
  }
  return numbers
}

function distance(left: Point, right: Point): number {
  return Math.hypot(left.x - right.x, left.y - right.y)
}

function orientPoints(points: Point[]): Point[] {
  if (points.length !== 4) throw new Error('需要 4 个定位标')
  const sum = (point: Point) => point.x + point.y
  const diff = (point: Point) => point.x - point.y
  const topLeft = points.reduce((best, point) => (sum(point) < sum(best) ? point : best))
  const bottomRight = points.reduce((best, point) => (sum(point) > sum(best) ? point : best))
  const topRight = points.reduce((best, point) => (diff(point) > diff(best) ? point : best))
  const bottomLeft = points.reduce((best, point) => (diff(point) < diff(best) ? point : best))
  const ordered = [topLeft, topRight, bottomLeft, bottomRight]
  if (new Set(ordered.map(point => `${point.x},${point.y}`)).size !== 4) {
    throw new Error('四个定位标分布过于集中，无法判断方位')
  }
  const cyclic = [topLeft, topRight, bottomRight, bottomLeft]
  const crosses = cyclic.map((origin, index) => {
    const first = cyclic[(index + 1) % 4]
    const second = cyclic[(index + 2) % 4]
    return (first.x - origin.x) * (second.y - origin.y) - (first.y - origin.y) * (second.x - origin.x)
  })
  if (crosses.some(value => Math.abs(value) <= 1e-6)) throw new Error('四个定位标存在三点共线')
  if (!crosses.every(value => value > 0)) throw new Error('四个定位标不能构成凸四边形')
  if (!(topLeft.x < topRight.x && bottomLeft.x < bottomRight.x && topLeft.y < bottomLeft.y && topRight.y < bottomRight.y)) {
    throw new Error('四个定位标不能构成端正的四边形')
  }
  return ordered
}

function checkBlockShape(numbers: number[], rows: number, cols: number, direction: Direction): void {
  if (!Number.isInteger(rows) || rows < 1 || !Number.isInteger(cols) || cols < 1) {
    throw new Error('行数和列数必须是正整数')
  }
  if (new Set(numbers).size !== numbers.length) throw new Error('题号范围存在重复题号')
  const lines = direction === 'column' ? Math.ceil(numbers.length / rows) : Math.ceil(numbers.length / cols)
  const provided = direction === 'column' ? cols : rows
  if (numbers.length > rows * cols || lines !== provided) {
    throw new Error(direction === 'column'
      ? `题号 ${numbers.length} 个，按每列 ${rows} 题需要 ${lines} 列（当前 ${cols} 列）`
      : `题号 ${numbers.length} 个，按每行 ${cols} 题需要 ${lines} 行（当前 ${rows} 行）`)
  }
}

function blockNumberCount(block: BlockDraft): number {
  try {
    return parseNumberSequence(block.range).length
  } catch {
    return 0
  }
}

function buildBlockQuestions(block: BlockDraft): { numbers: number[]; questions: Record<string, CalibrationBubble[]> } {
  const numbers = parseNumberSequence(block.range)
  checkBlockShape(numbers, block.rows, block.cols, block.direction)
  if (block.baseBubbles.length !== block.optionCount) throw new Error('首题选项气泡尚未采集完整')
  if (numbers.length > 1 && !block.lineRef) throw new Error('缺少下一题参照点')

  const base = block.baseBubbles
  const baseA = base[0]
  const lineDx = block.lineRef ? block.lineRef.x - baseA.x : 0
  const lineDy = block.lineRef ? block.lineRef.y - baseA.y : 0
  if (Math.hypot(lineDx, lineDy) < MIN_PITCH && numbers.length > 1) {
    throw new Error('下一题参照点与首题过近，请点击第 2 题的 A 气泡')
  }

  const multiLine = block.rows > 1 && block.cols > 1
  if (multiLine && !block.nextLineRef) throw new Error('缺少下一列/下一行首题的参照点')
  const nextDx = multiLine && block.nextLineRef ? block.nextLineRef.x - baseA.x : 0
  const nextDy = multiLine && block.nextLineRef ? block.nextLineRef.y - baseA.y : 0
  if (multiLine && Math.hypot(nextDx, nextDy) < MIN_PITCH) {
    throw new Error('下一列/下一行参照点与首题过近，请点击该列（行）第 1 题的 A 气泡')
  }

  const spacing = base.length > 1 ? distance(base[0], base[1]) : 24
  const width = Math.max(8, spacing * WIDTH_RATIO)
  const height = width * HEIGHT_RATIO

  const questions: Record<string, CalibrationBubble[]> = {}
  numbers.forEach((number, index) => {
    const row = block.direction === 'column' ? index % block.rows : Math.floor(index / block.cols)
    const col = block.direction === 'column' ? Math.floor(index / block.rows) : index % block.cols
    const lineStep = block.direction === 'column' ? row : col
    const nextStep = block.direction === 'column' ? col : row
    const offsetX = lineDx * lineStep + nextDx * nextStep
    const offsetY = lineDy * lineStep + nextDy * nextStep
    questions[String(number)] = base.map((center, optionIndex) => ({
      option: OPTION_LETTERS[optionIndex],
      x: Math.round(center.x + offsetX),
      y: Math.round(center.y + offsetY),
      width: Math.round(width),
      height: Math.round(height),
    }))
  })
  return { numbers, questions }
}

function bubblesFromCenters(centers: Point[], optionCount: number): CalibrationBubble[] {
  const spacing = centers.length > 1 ? distance(centers[0], centers[1]) : 24
  const width = Math.max(8, spacing * WIDTH_RATIO)
  const height = width * HEIGHT_RATIO
  return Array.from({ length: optionCount }, (_, index) => ({
    option: OPTION_LETTERS[index],
    x: Math.round(centers[index].x),
    y: Math.round(centers[index].y),
    width: Math.round(width),
    height: Math.round(height),
  }))
}

function blockStatus(block: BlockDraft): string {
  if (block.completed) return `已完成 ${block.generatedNumbers.length} 题`
  if (block.mode === 'manual') {
    const numbers = parseNumberSequence(block.range)
    const number = numbers[block.manualIndex]
    if (number === undefined) return '已完成'
    if (block.baseBubbles.length < block.optionCount) {
      return `第 ${number} 题（${block.manualIndex + 1}/${numbers.length}）：第 ${block.baseBubbles.length + 1}/${block.optionCount} 个气泡（${OPTION_LETTERS[block.baseBubbles.length]}）`
    }
    return `第 ${number} 题已采集，继续点击下一题`
  }
  if (block.baseBubbles.length < block.optionCount) {
    return `首题：点击第 ${block.baseBubbles.length + 1}/${block.optionCount} 个气泡（${OPTION_LETTERS[block.baseBubbles.length]}）`
  }
  if (blockNumberCount(block) <= 1) return '首题已采集，将自动生成'
  if (!block.lineRef) return '点击第 2 题的 A 气泡（推断间距）'
  return block.direction === 'column'
    ? '点击下一列第 1 题的 A 气泡（推断列距）'
    : '点击下一行第 1 题的 A 气泡（推断行距）'
}

export default function SheetCalibrator({ sheet, onClose, onSaved }: Props) {
  const [editor, setEditor] = useState<EditorState>({ pages: {}, past: [], future: [] })
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pageNumber, setPageNumber] = useState(1)
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null)
  const [draft, setDraft] = useState({
    mode: 'grid' as BlockMode,
    range: '1-15',
    optionCount: 4,
    direction: 'column' as Direction,
    rows: '15',
    cols: '1',
  })
  const [saving, setSaving] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const page = editor.pages[pageNumber] ?? newPage()
  const anchorsDone = page.anchors.every(Boolean)
  const questionNumbers = Object.keys(page.questions).map(Number).sort((left, right) => left - right)
  const collectingBlock =
    page.blocks.find(block => block.id === activeBlockId && !block.completed) ??
    page.blocks.find(block => !block.completed) ??
    null
  const currentStep = !anchorsDone ? 1 : questionNumbers.length ? 3 : 2

  const commit = (updater: (current: PageState) => PageState) => {
    setEditor(previous => {
      const current = previous.pages[pageNumber] ?? newPage()
      const next = updater(current)
      if (next === current) return previous
      return {
        pages: { ...previous.pages, [pageNumber]: next },
        past: [...previous.past.slice(-49), previous.pages],
        future: [],
      }
    })
  }

  const undo = () => setEditor(previous => {
    if (!previous.past.length) return previous
    return {
      pages: previous.past[previous.past.length - 1],
      past: previous.past.slice(0, -1),
      future: [previous.pages, ...previous.future].slice(0, 50),
    }
  })

  const redo = () => setEditor(previous => {
    if (!previous.future.length) return previous
    return {
      pages: previous.future[0],
      past: [...previous.past, previous.pages].slice(-50),
      future: previous.future.slice(1),
    }
  })

  useEffect(() => {
    api.getCalibration(sheet.id).then(existing => {
      if (!existing) return
      const pages: Record<number, PageState> = {}
      for (const item of existing.pages) {
        pages[item.pageIndex + 1] = {
          anchors: item.anchors.map(([x, y]) => ({ x, y })),
          anchorClicks: [],
          questions: Object.fromEntries(Object.entries(item.questions).map(([number, value]) => [number, value.bubbles])),
          blocks: [],
        }
      }
      setEditor({ pages, past: [], future: [] })
      setNotice('已载入现有标定数据，可继续标定或直接保存')
    }).catch(() => undefined)
  }, [sheet.id])

  useEffect(() => {
    setNatural(null)
    setActiveBlockId(null)
    setError('')
  }, [pageNumber])

  const handleClick = (event: MouseEvent<HTMLImageElement>) => {
    if (!natural) return
    event.preventDefault()
    const point = pagePoint(event, natural)
    setError('')
    setNotice('')

    if (!anchorsDone) {
      const clicks = [...page.anchorClicks, point]
      if (clicks.length < 4) {
        commit(current => ({ ...current, anchorClicks: clicks }))
        return
      }
      try {
        const ordered = orientPoints(clicks)
        commit(current => ({ ...current, anchors: ordered, anchorClicks: [] }))
        setNotice('已按点击位置自动判定方位：左上、右上、左下、右下，请核对画面角标')
      } catch (err) {
        commit(current => ({ ...current, anchorClicks: [] }))
        setError(`${err instanceof Error ? err.message : '定位标方位判定失败'}，请重新点击四个角标`)
      }
      return
    }

    if (!collectingBlock) {
      setError('请先在右侧「分块标定」中新建一个分块')
      return
    }
    collectBlockPoint(collectingBlock, point)
  }

  const collectBlockPoint = (block: BlockDraft, point: Point) => {
    if (block.mode === 'manual') {
      collectManualPoint(block, point)
      return
    }
    let nextBlock: BlockDraft
    if (block.baseBubbles.length < block.optionCount) {
      nextBlock = { ...block, baseBubbles: [...block.baseBubbles, point] }
    } else if (!block.lineRef) {
      nextBlock = { ...block, lineRef: point }
    } else if (block.rows > 1 && block.cols > 1 && !block.nextLineRef) {
      nextBlock = { ...block, nextLineRef: point }
    } else {
      return
    }

    const total = blockNumberCount(nextBlock)
    const ready = nextBlock.baseBubbles.length === nextBlock.optionCount
      && (total <= 1 || nextBlock.lineRef !== null)
      && (total <= 1 || nextBlock.rows <= 1 || nextBlock.cols <= 1 || nextBlock.nextLineRef !== null)
    if (!ready) {
      commit(current => ({ ...current, blocks: current.blocks.map(item => (item.id === block.id ? nextBlock : item)) }))
      return
    }

    try {
      const built = buildBlockQuestions(nextBlock)
      const conflict = Object.keys(built.questions).filter(number => page.questions[number])
      if (conflict.length) throw new Error(`题号 ${conflict.slice(0, 5).join('、')} 已被其它分块占用，请先删除重叠分块`)
      commit(current => ({
        ...current,
        questions: { ...current.questions, ...built.questions },
        blocks: current.blocks.map(item => (item.id === block.id
          ? { ...nextBlock, generatedNumbers: built.numbers, completed: true }
          : item)),
      }))
      setNotice(`分块 ${nextBlock.range} 已铺排 ${built.numbers.length} 题，请核对预览位置`)
      setDraft({ mode: 'grid', range: '', optionCount: 4, direction: 'column', rows: '', cols: '' })
    } catch (err) {
      commit(current => ({ ...current, blocks: current.blocks.map(item => (item.id === block.id ? nextBlock : item)) }))
      setError(err instanceof Error ? err.message : '分块生成失败')
    }
  }

  const collectManualPoint = (block: BlockDraft, point: Point) => {
    let numbers: number[]
    try {
      numbers = parseNumberSequence(block.range)
    } catch {
      setError('题号范围格式不正确，请删除该分块后重新创建')
      return
    }
    const centers = [...block.baseBubbles, point]
    if (centers.length < block.optionCount) {
      commit(current => ({ ...current, blocks: current.blocks.map(item => (item.id === block.id ? { ...item, baseBubbles: centers } : item)) }))
      return
    }
    const number = numbers[block.manualIndex]
    if (number === undefined) return
    if (page.questions[String(number)]) {
      setError(`第 ${number} 题已被其它分块占用，请先删除重叠分块`)
      return
    }
    const bubbles = bubblesFromCenters(centers, block.optionCount)
    const nextIndex = block.manualIndex + 1
    const done = nextIndex >= numbers.length
    commit(current => ({
      ...current,
      questions: { ...current.questions, [String(number)]: bubbles },
      blocks: current.blocks.map(item => (item.id === block.id
        ? {
          ...item,
          baseBubbles: [],
          manualIndex: nextIndex,
          generatedNumbers: [...item.generatedNumbers, number],
          completed: done,
        }
        : item)),
    }))
    if (done) {
      setNotice(`分块 ${block.range} 已手动标注完成（共 ${numbers.length} 题）`)
      setDraft({ mode: 'grid', range: '', optionCount: 4, direction: 'column', rows: '', cols: '' })
    } else {
      setNotice(`第 ${number} 题已记录，请继续标注第 ${numbers[nextIndex]} 题`)
    }
  }

  const addBlock = () => {
    setError('')
    setNotice('')
    if (!anchorsDone) {
      setError('请先完成步骤 1：标定四个定位标')
      return
    }
    if (!draft.range.trim()) {
      setError('请先填写题号范围，例如 1-15')
      return
    }
    let numbers: number[]
    try {
      numbers = parseNumberSequence(draft.range)
    } catch (err) {
      setError(err instanceof Error ? err.message : '题号范围格式不正确')
      return
    }
    const rows = Number(draft.rows)
    const cols = Number(draft.cols)
    if (draft.mode === 'grid') {
      try {
        checkBlockShape(numbers, rows, cols, draft.direction)
      } catch (err) {
        setError(err instanceof Error ? err.message : '分块配置不正确')
        return
      }
    }
    const occupied = numbers.filter(number => page.questions[String(number)])
    if (occupied.length) {
      setError(`题号 ${occupied.slice(0, 5).join('、')} 已存在标定，请调整范围或先删除重叠分块`)
      return
    }
    const block: BlockDraft = {
      id: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
      mode: draft.mode,
      range: draft.range.trim(),
      optionCount: draft.optionCount,
      direction: draft.direction,
      rows: draft.mode === 'manual' ? 1 : rows,
      cols: draft.mode === 'manual' ? 1 : cols,
      baseBubbles: [],
      lineRef: null,
      nextLineRef: null,
      manualIndex: 0,
      generatedNumbers: [],
      completed: false,
    }
    commit(current => ({ ...current, blocks: [...current.blocks, block] }))
    setActiveBlockId(block.id)
    setNotice(`已创建分块 ${block.range}，请点击该分块首题的 ${block.optionCount} 个选项气泡`)
  }

  const removeBlock = (block: BlockDraft) => {
    commit(current => {
      const questions = { ...current.questions }
      for (const number of block.generatedNumbers) delete questions[String(number)]
      return { ...current, questions, blocks: current.blocks.filter(item => item.id !== block.id) }
    })
    if (activeBlockId === block.id) setActiveBlockId(null)
  }

  const resetBlock = (block: BlockDraft) => {
    commit(current => {
      const questions = { ...current.questions }
      for (const number of block.generatedNumbers) delete questions[String(number)]
      return {
        ...current,
        questions,
        blocks: current.blocks.map(item => (item.id === block.id
          ? {
            ...item,
            baseBubbles: [],
            lineRef: null,
            nextLineRef: null,
            manualIndex: 0,
            generatedNumbers: [],
            completed: false,
          }
          : item)),
      }
    })
    setActiveBlockId(block.id)
    setNotice(`已清空分块 ${block.range} 的坐标，请重新标定`)
  }

  const undoBlockPoint = (block: BlockDraft) => {
    commit(current => {
      let questions = current.questions
      if (block.mode === 'manual' && !block.baseBubbles.length && block.manualIndex && !block.completed) {
        const numbers = parseNumberSequence(block.range)
        const last = numbers[block.manualIndex - 1]
        if (last !== undefined) {
          questions = { ...questions }
          delete questions[String(last)]
        }
      }
      return {
        ...current,
        questions,
        blocks: current.blocks.map(item => {
          if (item.id !== block.id || item.completed) return item
          if (item.baseBubbles.length) return { ...item, baseBubbles: item.baseBubbles.slice(0, -1) }
          if (item.mode === 'manual') {
            if (!item.manualIndex) return item
            const numbers = parseNumberSequence(item.range)
            const last = numbers[item.manualIndex - 1]
            const bubbles = current.questions[String(last)] ?? []
            return {
              ...item,
              manualIndex: item.manualIndex - 1,
              baseBubbles: bubbles.slice(0, -1).map(bubble => ({ x: bubble.x, y: bubble.y })),
              generatedNumbers: item.generatedNumbers.filter(number => number !== last),
            }
          }
          if (item.nextLineRef) return { ...item, nextLineRef: null }
          if (item.lineRef) return { ...item, lineRef: null }
          return { ...item, baseBubbles: item.baseBubbles.slice(0, -1) }
        }),
      }
    })
  }

  const resetAnchors = () => {
    commit(current => ({ ...current, anchors: [null, null, null, null], anchorClicks: [] }))
    setActiveBlockId(null)
  }

  const resetCalibration = () => {
    const hasContent = Object.values(editor.pages).some(item =>
      item.anchors.some(Boolean) || Object.keys(item.questions).length > 0 || item.blocks.length > 0)
    if (hasContent && !window.confirm('重置会清空全部页面的定位标与题组坐标，需要重新标定，确定继续？')) return
    setEditor(previous => ({ pages: {}, past: [...previous.past.slice(-49), previous.pages], future: [] }))
    setActiveBlockId(null)
    setError('')
    setNotice('已重置标定，请从步骤 1 重新点击四个定位标')
  }

  const detectAnchors = async () => {
    setDetecting(true)
    setError('')
    setNotice('')
    try {
      const result = await api.autoDetectSheet(sheet.id, pageNumber, 'column', true)
      if (result.anchors.length !== 4) throw new Error('未能检测到 4 个定位标')
      commit(current => ({
        ...current,
        anchors: result.anchors.map(([x, y]) => ({ x: Math.round(x), y: Math.round(y) })),
        anchorClicks: [],
      }))
      setNotice('已自动检测到 4 个定位标，请核对角标位置')
    } catch (err) {
      setError(err instanceof Error ? err.message : '定位标自动检测失败，请手动点击四个角标')
    } finally {
      setDetecting(false)
    }
  }

  const save = async () => {
    setError('')
    setNotice('')
    if (!anchorsDone) {
      setError('请先完成步骤 1：标定四个定位标')
      return
    }
    const unfinished = Object.entries(editor.pages)
      .flatMap(([pageKey, item]) => item.blocks
        .filter(block => !block.completed)
        .map(block => `第 ${pageKey} 页 ${block.range}`))
    if (unfinished.length) {
      setError(`以下分块尚未完成标定：${unfinished.slice(0, 3).join('、')}${unfinished.length > 3 ? ' 等' : ''}`)
      return
    }
    const pages = Object.entries(editor.pages)
      .map(([pageKey, item]) => ({ pageIndex: Number(pageKey) - 1, page: item }))
      .filter(item => Object.keys(item.page.questions).length > 0)
      .sort((left, right) => left.pageIndex - right.pageIndex)
    if (!pages.length) {
      setError('请先完成至少一个分块的标定')
      return
    }
    const incomplete = pages.find(item => item.page.anchors.some(anchor => !anchor))
    if (incomplete) {
      setError(`第 ${incomplete.pageIndex + 1} 页缺少定位标，请先完成步骤 1`)
      return
    }
    setSaving(true)
    try {
      const spec: SheetCalibration = {
        schemaVersion: 2,
        pages: pages.map(item => ({
          pageIndex: item.pageIndex,
          anchors: item.page.anchors.map(anchor => [anchor!.x, anchor!.y] as [number, number]),
          questions: Object.fromEntries(Object.entries(item.page.questions).map(([number, bubbles]) => [number, { bubbles }])),
        })),
      }
      const saved = await api.saveCalibration(sheet.id, spec)
      onSaved(saved)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请稍后重试')
    } finally {
      setSaving(false)
    }
  }

  const hint = !anchorsDone
    ? `步骤 1：任意顺序点击答题卡四个角的定位标（已点 ${page.anchorClicks.length}/4）`
    : collectingBlock
      ? blockStatus(collectingBlock)
      : questionNumbers.length
        ? '所有分块已完成，请核对位置后在右侧保存'
        : '步骤 2：先在右侧新建分块（题号范围 + 选项数），再点击首题气泡'

  const stepTone = (step: number) => {
    if (step < currentStep) return 'bg-pine-wash text-pine ring-emerald-200'
    if (step === currentStep) return 'bg-dai-wash text-dai ring-dai/30'
    return 'bg-paper-sunken/35 text-ink-3 ring-line'
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-ink/55 backdrop-blur-sm">
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative flex min-h-0 flex-1 flex-col bg-paper-sunken/60 p-4">
          <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink">
                坐标标定 · {sheet.name}{sheet.pageCount > 1 ? ` · 第 ${pageNumber} 页` : ''}
              </h2>
              <p className="mt-0.5 text-[11px] text-ink-2">{hint}</p>
              {sheet.pageCount > 1 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {Array.from({ length: sheet.pageCount }, (_, index) => index + 1).map(page => (
                    <button
                      key={page}
                      onClick={() => setPageNumber(page)}
                      className={`rounded-md px-2.5 py-1 text-[11px] ring-1 ${page === pageNumber ? 'bg-dai-wash text-dai ring-dai/30' : 'bg-paper-raised text-ink-2 ring-line hover:ring-line-strong'}`}
                    >
                      第 {page} 页
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                disabled
                title="自动检测版式：后续开发"
                className="flex cursor-not-allowed items-center gap-1.5 rounded-md bg-paper-sunken/60 px-3 py-1.5 text-[11px] text-ink-3 ring-1 ring-line"
              >
                <Wand2 size={12} />自动检测版式
              </button>
              <button onClick={() => setZoom(value => (value === 1 ? 2 : 1))} className="rounded-md bg-paper-raised px-3 py-1.5 text-[11px] text-ink-2 ring-1 ring-ink/[0.08] hover:text-ink">
                {zoom === 1 ? '放大 2×' : '缩小 1×'}
              </button>
              <button onClick={onClose} aria-label="关闭" className="rounded-md bg-paper-raised p-2 text-ink-2 ring-1 ring-ink/[0.08] hover:text-ink"><X size={16} /></button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-auto rounded-md bg-paper-raised p-3 ring-1 ring-ink/[0.06]">
            <div className="relative mx-auto" style={{ width: `${zoom * 100}%`, maxWidth: zoom === 1 ? 640 : 'none' }}>
              <AuthImage
                key={pageNumber}
                src={sheet.previewUrls[pageNumber - 1]}
                alt={`${sheet.name} 第 ${pageNumber} 页标定`}
                onClick={handleClick}
                onLoaded={setNatural}
                className="block w-full cursor-crosshair select-none"
              />
              {natural && page.anchors.map((anchor, index) => anchor && (
                <span
                  key={`anchor-${index}`}
                  className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border-2 border-dai bg-dai/15 px-1 py-0.5 text-[9px] font-medium text-dai"
                  style={{ left: `${anchor.x / natural.width * 100}%`, top: `${anchor.y / natural.height * 100}%` }}
                >
                  {ANCHOR_LABELS[index]}
                </span>
              ))}
              {natural && page.anchorClicks.map((point, index) => (
                <span key={`click-${index}`} className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-rattan bg-rattan/35" style={{ left: `${point.x / natural.width * 100}%`, top: `${point.y / natural.height * 100}%`, width: 12, height: 12 }} />
              ))}
              {natural && questionNumbers.map(number => page.questions[String(number)].map((bubble, index) => (
                <span
                  key={`${number}-${bubble.option}`}
                  title={`${number} ${bubble.option}`}
                  className="pointer-events-none absolute z-10 rounded-sm border border-[#446B58]/80 bg-[#446B58]/15"
                  style={{
                    left: `${(bubble.x - bubble.width / 2) / natural.width * 100}%`,
                    top: `${(bubble.y - bubble.height / 2) / natural.height * 100}%`,
                    width: `${bubble.width / natural.width * 100}%`,
                    height: `${bubble.height / natural.height * 100}%`,
                  }}
                >
                  {index === 0 && <span className="absolute -left-1 -top-2.5 text-[8px] text-pine/80">{number}</span>}
                </span>
              )))}
              {natural && collectingBlock?.baseBubbles.map((point, index) => (
                <span key={`base-${index}`} className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-rattan bg-rattan/45" style={{ left: `${point.x / natural.width * 100}%`, top: `${point.y / natural.height * 100}%`, width: 10, height: 10 }} />
              ))}
              {natural && collectingBlock?.lineRef && (
                <span className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-cinnabar bg-cinnabar/20" style={{ left: `${collectingBlock.lineRef.x / natural.width * 100}%`, top: `${collectingBlock.lineRef.y / natural.height * 100}%`, width: 10, height: 10 }} />
              )}
              {natural && collectingBlock?.nextLineRef && (
                <span className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bamboo bg-bamboo/40" style={{ left: `${collectingBlock.nextLineRef.x / natural.width * 100}%`, top: `${collectingBlock.nextLineRef.y / natural.height * 100}%`, width: 10, height: 10 }} />
              )}
            </div>
          </div>
        </div>

        <aside className="flex w-full shrink-0 flex-col gap-4 overflow-auto border-t border-line bg-paper-raised p-4 lg:w-96 lg:border-l lg:border-t-0">
          <div className="flex items-center gap-1.5">
            {[{ step: 1, label: '定位标' }, { step: 2, label: '分块标定' }, { step: 3, label: '校验保存' }].map(item => (
              <span key={item.step} className={`flex-1 rounded-md px-2 py-1.5 text-center text-[11px] ring-1 ${stepTone(item.step)}`}>
                {item.step}. {item.label}
              </span>
            ))}
            <button onClick={undo} disabled={!editor.past.length} title="撤销" className="rounded-md bg-paper-raised p-1.5 text-ink-2 ring-1 ring-line hover:text-ink disabled:opacity-40"><Undo2 size={14} /></button>
            <button onClick={redo} disabled={!editor.future.length} title="重做" className="rounded-md bg-paper-raised p-1.5 text-ink-2 ring-1 ring-line hover:text-ink disabled:opacity-40"><Redo2 size={14} /></button>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-ink-3">步骤 1 · 四角定位标</p>
              <button onClick={detectAnchors} disabled={detecting} className="flex items-center gap-1 text-[11px] text-cinnabar hover:text-cinnabar-hover disabled:opacity-60">
                {detecting ? <Loader2 size={11} className="animate-spin" /> : <Wand2 size={11} />}
                自动检测
              </button>
            </div>
            <p className="mt-1 text-[10px] leading-4 text-ink-3">点击顺序不限，第四点落下后自动判定左上/右上/左下/右下。</p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {page.anchors.map((anchor, index) => (
                <span key={index} className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] ring-1 ${anchor ? 'bg-dai-wash text-dai ring-dai/25' : 'bg-paper-sunken/35 text-ink-3 ring-line'}`}>
                  <CircleDot size={12} />{ANCHOR_LABELS[index]}{anchor ? ` (${anchor.x}, ${anchor.y})` : ''}
                </span>
              ))}
            </div>
            {anchorsDone && (
              <button onClick={resetAnchors} title="只重标四角，保留已生成的题组坐标；要清空全部内容请用右上角「重置」" className="mt-2 flex items-center gap-1 text-[11px] text-ink-3 hover:text-cinnabar">
                <RotateCcw size={11} />重标四角（保留题组）
              </button>
            )}
          </div>

          <div className={`border-t border-line pt-3 ${anchorsDone ? '' : 'opacity-50'}`}>
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-ink-3">
              步骤 2 · 分块标定 {!anchorsDone && <Lock size={11} />}
            </p>
            {anchorsDone ? (
              <>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <label className="col-span-2 flex items-center gap-1.5 text-[11px] text-ink-2">
                    题号范围
                    <input
                      value={draft.range}
                      onChange={event => setDraft(prev => ({ ...prev, range: event.target.value }))}
                      placeholder="1-15"
                      className="h-8 min-w-0 flex-1 rounded-md border border-line px-2 text-xs outline-none focus:border-dai"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-ink-2">
                    选项数
                    <select
                      value={draft.optionCount}
                      onChange={event => setDraft(prev => ({ ...prev, optionCount: Number(event.target.value) }))}
                      className="h-8 flex-1 rounded-md border border-line px-1 text-xs outline-none focus:border-dai"
                    >
                      {[2, 3, 4, 5, 6, 7].map(count => <option key={count} value={count}>{count}</option>)}
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-ink-2">
                    标定方式
                    <select
                      value={draft.mode}
                      onChange={event => setDraft(prev => ({ ...prev, mode: event.target.value as BlockMode }))}
                      className="h-8 flex-1 rounded-md border border-line px-1 text-xs outline-none focus:border-dai"
                    >
                      <option value="grid">等间距铺排</option>
                      <option value="manual">逐题手动</option>
                    </select>
                  </label>
                  {draft.mode === 'grid' ? (
                    <>
                      <label className="flex items-center gap-1.5 text-[11px] text-ink-2">
                        编号方向
                        <select
                          value={draft.direction}
                          onChange={event => setDraft(prev => ({ ...prev, direction: event.target.value as Direction }))}
                          className="h-8 flex-1 rounded-md border border-line px-1 text-xs outline-none focus:border-dai"
                        >
                          <option value="column">按列（向下）</option>
                          <option value="row">按行（向右）</option>
                        </select>
                      </label>
                      <label className="flex items-center gap-1.5 text-[11px] text-ink-2">
                        行数
                        <input
                          value={draft.rows}
                          onChange={event => setDraft(prev => ({ ...prev, rows: event.target.value.replace(/\D/g, '') }))}
                          inputMode="numeric"
                          placeholder="4"
                          className="h-8 w-16 rounded-md border border-line px-2 text-xs outline-none focus:border-dai"
                        />
                      </label>
                      <label className="flex items-center gap-1.5 text-[11px] text-ink-2">
                        列数
                        <input
                          value={draft.cols}
                          onChange={event => setDraft(prev => ({ ...prev, cols: event.target.value.replace(/\D/g, '') }))}
                          inputMode="numeric"
                          placeholder="1"
                          className="h-8 w-16 rounded-md border border-line px-2 text-xs outline-none focus:border-dai"
                        />
                      </label>
                    </>
                  ) : (
                    <p className="col-span-2 text-[10px] leading-4 text-ink-3">
                      逐题手动：按题号范围顺序标注，点完一题的全部选项气泡后自动进入下一题，适合行列间距不规则的答题卡。
                    </p>
                  )}
                </div>
                <button onClick={addBlock} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md bg-dai px-3 py-1.5 text-[11px] font-medium text-paper-raised hover:bg-dai-hover">
                  <Plus size={12} />添加分块
                </button>

                <div className="mt-2 space-y-1.5">
                  {page.blocks.map(block => (
                    <div
                      key={block.id}
                      onClick={() => setActiveBlockId(block.id)}
                      className={`cursor-pointer rounded-md px-2.5 py-2 text-[11px] ring-1 ${collectingBlock?.id === block.id ? 'bg-rattan-wash/60 ring-rattan/40' : 'bg-paper-sunken/35 ring-line'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-ink">{block.range}</span>
                        <span className="text-[10px] text-ink-3">
                          {block.mode === 'manual'
                            ? `逐题手动 · ${block.optionCount} 选项`
                            : `${block.rows}×${block.cols} · ${block.optionCount} 选项 · ${block.direction === 'column' ? '按列' : '按行'}`}
                        </span>
                      </div>
                      <p className={`mt-0.5 ${block.completed ? 'text-pine' : 'text-ink-2'}`}>{blockStatus(block)}</p>
                      <div className="mt-1 flex items-center gap-2">
                        {!block.completed ? (
                          <button onClick={event => { event.stopPropagation(); undoBlockPoint(block) }} className="text-ink-3 hover:text-ink">撤销上一点</button>
                        ) : (
                          <button onClick={event => { event.stopPropagation(); resetBlock(block) }} className="text-ink-3 hover:text-ink">重标</button>
                        )}
                        <button onClick={event => { event.stopPropagation(); removeBlock(block) }} className="flex items-center gap-0.5 text-ink-3 hover:text-cinnabar"><Trash2 size={10} />删除</button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="mt-1 text-[10px] text-ink-3">请先完成步骤 1 的四个定位标。</p>
            )}
          </div>

          <div className={`border-t border-line pt-3 ${questionNumbers.length ? '' : 'opacity-50'}`}>
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-ink-3">
              步骤 3 · 校验保存 {!questionNumbers.length && <Lock size={11} />}
            </p>
            <div className="mt-2 flex items-center justify-between text-[11px] text-ink-2">
              <span>当前页 {questionNumbers.length} 题</span>
              <span>{page.blocks.length} 个分块</span>
            </div>
            {page.blocks.some(block => !block.completed) && (
              <p className="mt-1 text-[10px] text-rattan">存在未完成的分块，保存前请继续标定或删除。</p>
            )}
            <p className="mt-1 text-[10px] leading-4 text-ink-3">保存后 OMR 只读取已生成的题组坐标；分块仅用于辅助标定，不写入模板。</p>
          </div>

          {error && <p role="alert" className="rounded-md bg-cinnabar-wash px-3 py-2 text-xs text-cinnabar">{error}</p>}
          {notice && !error && <p className="rounded-md bg-dai-wash px-3 py-2 text-xs text-dai">{notice}</p>}

          <div className="mt-auto flex items-center gap-2 pt-2">
            <button
              onClick={save}
              disabled={saving || !anchorsDone || !questionNumbers.length}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-dai text-sm font-medium text-paper-raised transition hover:bg-dai-hover disabled:opacity-40"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
              {saving ? '保存中…' : '保存标定'}
            </button>
            <button onClick={onClose} className="h-10 rounded-md px-4 text-sm text-ink-2 ring-1 ring-line hover:text-ink">取消</button>
          </div>
          <button
            onClick={resetCalibration}
            className="flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-cinnabar/45 bg-cinnabar-wash/60 text-sm font-medium text-cinnabar transition-colors hover:bg-cinnabar-wash hover:border-cinnabar"
          >
            <RotateCcw size={15} />重置标定（清空定位标与全部题组）
          </button>
          <p className="text-[10px] leading-relaxed text-ink-3">
            标定后该模板即可用于批改：选择题按标定坐标由本地 OMR 判读，主观题进入人工复核录入。多页答题卡请逐页切换并标定，未标定的页面不会被 OMR 识别。
          </p>
        </aside>
      </div>
    </div>,
    document.body,
  )
}
