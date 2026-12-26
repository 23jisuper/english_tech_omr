﻿﻿﻿import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

export default function Modal({ title, description, onClose, children, footer, wide = false }: { title: string; description?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKeyDown)
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKeyDown) }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
      <section role="dialog" aria-modal="true" aria-label={title} className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-md border border-line-strong bg-paper-raised shadow-[0_24px_64px_rgba(38,36,33,0.16)] ${wide ? 'max-w-[1200px]' : 'max-w-2xl'}`}>
        <header className="flex shrink-0 items-center justify-between border-b border-line px-6 py-4">
          <div>
            <h2 className="font-serif text-[17px] font-semibold tracking-[0.08em] text-ink">{title}</h2>
            {description && <p className="mt-1 text-xs tracking-wide text-ink-2">{description}</p>}
          </div>
          <button onClick={onClose} aria-label="关闭" className="rounded-md p-1.5 text-ink-3 transition-colors hover:bg-paper-sunken hover:text-ink"><X size={17} /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <footer className="shrink-0 border-t border-line bg-paper px-6 py-3.5">{footer}</footer>}
      </section>
    </div>
  )
}
