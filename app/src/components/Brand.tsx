import { GraduationCap } from 'lucide-react'

export default function Brand({ inverse = false, compact = false }: { inverse?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${inverse ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'}`}><GraduationCap size={21} strokeWidth={1.8} /></span>
      {!compact && <div><div className={`text-[17px] font-semibold tracking-tight ${inverse ? 'text-white' : 'text-slate-900'}`}>英语智评</div><div className={`mt-0.5 text-[9px] font-medium tracking-[2px] ${inverse ? 'text-slate-400' : 'text-slate-400'}`}>ENGLISH AI</div></div>}
    </div>
  )
}
