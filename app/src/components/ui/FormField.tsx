import type { ReactNode } from 'react'

export default function FormField({ label, hint, required, children, className = '' }: { label: string; hint?: string; required?: boolean; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-2 flex items-center justify-between text-xs font-medium tracking-wider text-ink-2">
        <span>{label}{required && <b className="ml-1 font-normal text-cinnabar">*</b>}</span>
        {hint && <span className="font-normal text-ink-3">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

export const inputClassName = 'field-input'
