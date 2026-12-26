﻿import { useEffect, useState, type ImgHTMLAttributes, type ReactNode, type Ref } from 'react'
import { ChevronLeft, ChevronRight, Images, ImageOff } from 'lucide-react'
import { loadImage } from '@/lib/api'

/** img 标签无法携带 Authorization 头，改为 fetch blob URL 加载。 */
export function AuthImage({ src, alt, className, onLoaded, imageRef, ...rest }: {
  src: string
  alt: string
  className?: string
  onLoaded?: (info: { width: number; height: number }) => void
  imageRef?: Ref<HTMLImageElement>
} & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'className' | 'ref' | 'onLoad'>) {
  const [blobUrl, setBlobUrl] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    setBlobUrl(''); setFailed(false)
    loadImage(src)
      .then(url => { if (alive) setBlobUrl(url) })
      .catch(() => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [src])
  if (failed) return <div className={`flex flex-col items-center justify-center gap-2 rounded-md bg-paper-sunken/60 text-ink-3 ${className}`}><ImageOff size={22} /><span className="text-xs">答题卡图片加载失败，请刷新重试</span></div>
  if (!blobUrl) return <div className={`${className} animate-pulse rounded-md bg-paper-sunken/70`} />
  return (
    <img
      {...rest}
      ref={imageRef}
      src={blobUrl}
      alt={alt}
      className={className}
      onLoad={event => {
        const image = event.currentTarget
        onLoaded?.({ width: image.naturalWidth, height: image.naturalHeight })
      }}
    />
  )
}

interface Props {
  imageUrls: string[]
  studentName: string
  renderOverlay?: (page: number) => ReactNode
  activePage?: number
  activeKey?: string
}

export default function SubmissionPages({ imageUrls, studentName, renderOverlay, activePage, activeKey }: Props) {
  const [page, setPage] = useState(0)
  // 外部 activePage/activeKey 变化时在渲染期间同步（React 推荐的 adjust-state-during-render 模式）
  const [sync, setSync] = useState({ key: activeKey, page: activePage })
  const keyChanged = activeKey !== undefined && activeKey !== sync.key
  const pageChanged = activePage !== undefined && activePage !== sync.page
  if (keyChanged || pageChanged) {
    setSync({ key: activeKey, page: activePage })
    if (activePage !== undefined) setPage(Math.min(Math.max(0, activePage), Math.max(0, imageUrls.length - 1)))
  }
  const current = Math.min(page, Math.max(0, imageUrls.length - 1))
  return (
    <section className="overflow-hidden rounded-md border bg-paper-raised xl:sticky xl:top-24">
      <div className="flex items-center justify-between border-b px-5 py-4"><h3 className="flex items-center gap-2 text-xs font-semibold"><Images size={15} className="text-ink-2" />原始答题卡</h3><span className="text-[10px] text-ink-3">共 {imageUrls.length} 页 · 点击题目对照原图</span></div>
      {imageUrls.length > 1 && <div className="flex items-center justify-between border-b border-line bg-paper-sunken/28 px-4 py-2.5"><button type="button" disabled={current === 0} onClick={() => setPage(value => Math.max(0, value - 1))} className="flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[10px] text-ink-2 hover:bg-paper-raised disabled:opacity-30"><ChevronLeft size={13} />上一页</button><div className="flex gap-1.5">{imageUrls.map((url, index) => <button type="button" key={url} aria-label={`查看第 ${index + 1} 页`} onClick={() => setPage(index)} className={`h-1.5 rounded-full transition-all ${current === index ? 'w-5 bg-dai' : 'w-1.5 bg-line-strong'}`} />)}</div><button type="button" disabled={current === imageUrls.length - 1} onClick={() => setPage(value => Math.min(imageUrls.length - 1, value + 1))} className="flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[10px] text-ink-2 hover:bg-paper-raised disabled:opacity-30">下一页<ChevronRight size={13} /></button></div>}
      <div className="flex max-h-[720px] min-h-96 items-center justify-center bg-paper-sunken/55 p-4">
        <div className="relative w-full">
          <AuthImage key={imageUrls[current]} src={imageUrls[current]} alt={`${studentName}的答题卡第 ${current + 1} 页`} className="mx-auto block max-h-[650px] max-w-full rounded-md object-contain shadow-sm" />
          {renderOverlay && <div className="absolute inset-0">{renderOverlay(current)}</div>}
        </div>
      </div>
    </section>
  )
}
