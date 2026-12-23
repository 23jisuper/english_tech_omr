import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { BarChart3, BookOpenCheck, FileImage, ScanSearch, Sparkles, UploadCloud } from 'lucide-react'
import type { Health, View } from '@/types'
import Brand from './Brand'

const navigation: { id: View; label: string; icon: typeof UploadCloud; group: 'flow' | 'sheet' }[] = [
  { id: 'upload', label: '答题卡批改', icon: UploadCloud, group: 'flow' },
  { id: 'omr', label: 'OMR 试验台', icon: ScanSearch, group: 'flow' },
  { id: 'results', label: '成绩中心', icon: BarChart3, group: 'flow' },
  { id: 'exams', label: '试卷管理', icon: BookOpenCheck, group: 'sheet' },
  { id: 'sheets', label: '答题卡管理', icon: FileImage, group: 'sheet' },
]

export default function Shell({ children, view, onNavigate, onOpenGuide, health, backendError }: { children: ReactNode; view: View; onNavigate: (view: View) => void; onOpenGuide: () => void; health: Health | null; backendError: boolean }) {
  const [scrolled, setScrolled] = useState(false)
  const [guideSeen, setGuideSeen] = useState(true)

  useEffect(() => {
    setGuideSeen(Boolean(localStorage.getItem('omr-guide-seen')))
  }, [])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <div className="min-h-screen text-ink">
      <header className={`sticky top-0 z-30 border-b bg-paper/85 backdrop-blur-xl transition-[border-color,box-shadow] duration-300 ${scrolled ? 'border-line shadow-[0_16px_40px_-36px_hsl(var(--ink))]' : 'border-transparent'}`}>
        <div className="mx-auto flex h-[68px] w-full max-w-[1400px] items-center gap-6 px-5 md:px-8">
          <Brand />
          <nav className="-mb-px flex flex-1 items-stretch gap-0.5 self-stretch overflow-x-auto" aria-label="主导航">
            {navigation.map((item, index) => {
              const active = view === item.id
              return (
                <span key={item.id} className="flex items-stretch">
                  {index === 3 && <span className="my-auto mr-1 h-4 w-px bg-line" aria-hidden="true" />}
                  <button
                    onClick={() => onNavigate(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex shrink-0 items-center gap-2 px-3.5 text-[13px] transition-colors duration-150 ${active ? 'font-medium text-ink' : 'text-ink-2 hover:text-ink'}`}
                  >
                    <item.icon size={15} strokeWidth={1.8} className="shrink-0" />
                    <span className="whitespace-nowrap">{item.label}</span>
                    <span className={`absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-ink transition-opacity duration-150 ${active ? 'opacity-100' : 'opacity-0'}`} />
                  </button>
                </span>
              )
            })}
          </nav>
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden items-center gap-2 text-[11.5px] text-ink-2 xl:flex">
              <span className={`h-1.5 w-1.5 rounded-full ${backendError ? 'bg-cinnabar' : 'bg-bamboo'}`} />
              {backendError ? '服务未连接' : 'OMR 引擎在线'}
              <span className="text-ink-3">v{health?.version ?? '—'}</span>
            </span>
            <button onClick={onOpenGuide} className="relative inline-flex items-center gap-2 rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-paper-raised shadow-[0_10px_24px_-14px_hsl(var(--ink))] transition-colors hover:bg-dai-hover">
              <Sparkles size={14} strokeWidth={1.9} />
              <span className="whitespace-nowrap">新手指引</span>
              {!guideSeen && (
                <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rattan opacity-70" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rattan" />
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {backendError && <div className="border-b border-cinnabar/25 bg-cinnabar-wash px-6 py-2 text-center text-xs text-cinnabar-hover">后端服务未连接，请确认服务已启动后刷新页面。</div>}

      <main className="mx-auto w-full max-w-[1400px] px-5 pb-24 pt-8 md:px-8 md:pt-10">{children}</main>
    </div>
  )
}
