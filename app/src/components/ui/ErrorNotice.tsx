import { AlertCircle, ArrowRight } from 'lucide-react'
import type { View } from '@/types'
import { explainError } from '@/lib/errorGuide'

export default function ErrorNotice({ message, onNavigate }: { message: string; onNavigate?: (view: View) => void }) {
  const guide = explainError(message)
  if (!guide) {
    return (
      <div role="alert" className="flex items-start gap-2 rounded-md border border-cinnabar/25 bg-cinnabar-wash/70 px-3.5 py-2.5 text-xs leading-5 text-cinnabar-hover">
        <AlertCircle size={15} className="mt-0.5 shrink-0" />
        {message}
      </div>
    )
  }
  return (
    <div role="alert" className="rounded-md border border-cinnabar/25 bg-cinnabar-wash/60 p-3.5 text-xs">
      <div className="flex items-start gap-2">
        <AlertCircle size={15} className="mt-0.5 shrink-0 text-cinnabar" />
        <div className="min-w-0">
          <p className="font-semibold text-cinnabar-hover">{guide.title}</p>
          <p className="mt-1 leading-5 text-ink-2">{guide.detail}</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 leading-5 text-ink-2">
            {guide.hints.map(hint => <li key={hint}>{hint}</li>)}
          </ul>
          {guide.actions && onNavigate && (
            <div className="mt-3 flex flex-wrap gap-2">
              {guide.actions.map(action => (
                <button
                  key={action.view}
                  type="button"
                  onClick={() => onNavigate(action.view)}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-line-strong bg-paper-raised px-2.5 text-[11px] font-medium text-ink transition-colors hover:border-dai hover:text-dai"
                >
                  {action.label}
                  <ArrowRight size={12} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
