import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export default function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; icon?: LucideIcon; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-5 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="mb-2 text-[10.5px] font-medium uppercase tracking-[0.2em] text-ink-3">{eyebrow}</p>}
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink md:text-[30px]">{title}</h1>
        {description && <p className="mt-2.5 max-w-3xl text-[13px] leading-6 text-ink-2">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:pb-1.5">{action}</div>}
    </div>
  )
}
