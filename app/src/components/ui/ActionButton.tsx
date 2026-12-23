import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
  loading?: boolean
  icon?: ReactNode
}

const variants = {
  primary: 'border-dai bg-dai text-paper-raised shadow-[0_8px_18px_-14px_hsl(var(--dai)/0.85)] hover:border-dai-hover hover:bg-dai-hover active:translate-y-px',
  secondary: 'border-line-strong bg-paper-raised text-ink hover:border-ink-3 hover:bg-paper-sunken/45',
  ghost: 'border-transparent bg-transparent text-ink-2 hover:bg-paper-sunken/55 hover:text-ink',
  danger: 'border-cinnabar/30 bg-paper-raised text-cinnabar hover:bg-cinnabar-wash',
}

export default function Button({ variant = 'primary', size = 'md', loading, icon, className = '', children, disabled, ...props }: ButtonProps) {
  return (
    <button
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border font-medium tracking-[0.04em] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dai/25 disabled:cursor-not-allowed disabled:opacity-45 ${size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-[13px]'} ${variants[variant]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 size={14} className="animate-spin" /> : icon}
      {children}
    </button>
  )
}
