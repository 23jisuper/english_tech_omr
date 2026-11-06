import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
  loading?: boolean
  icon?: ReactNode
}

const variants = {
  primary: 'border-transparent bg-[#b2556e] text-white hover:bg-[#c2657f] active:bg-[#006edb]',
  secondary: 'border-transparent bg-slate-900/[0.06] text-[#b2556e] hover:bg-slate-900/[0.1]',
  ghost: 'border-transparent bg-transparent text-slate-500 hover:bg-slate-900/[0.05] hover:text-slate-900',
  danger: 'border-transparent bg-rose-50 text-rose-600 hover:bg-rose-100',
}

export default function Button({ variant = 'primary', size = 'md', loading, icon, className = '', children, disabled, ...props }: ButtonProps) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-full border font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b2556e]/40 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 ${size === 'sm' ? 'h-9 px-4 text-xs' : 'h-11 px-5 text-sm'} ${variants[variant]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 size={16} className="animate-spin" /> : icon}
      {children}
    </button>
  )
}
