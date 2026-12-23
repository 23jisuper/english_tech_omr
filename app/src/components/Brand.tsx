export default function Brand() {
  return (
    <div className="flex shrink-0 items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-ink text-paper-raised" aria-hidden="true">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 8V5a1 1 0 0 1 1-1h3" />
          <path d="M16 4h3a1 1 0 0 1 1 1v3" />
          <path d="M20 16v3a1 1 0 0 1-1 1h-3" />
          <path d="M8 20H5a1 1 0 0 1-1-1v-3" />
          <circle cx="12" cy="12" r="2.1" fill="currentColor" stroke="none" />
        </svg>
      </span>
      <div className="leading-none">
        <div className="text-[15px] font-semibold tracking-tight text-ink">英语智能阅卷</div>
        <div className="mt-1 text-[9.5px] font-medium tracking-[0.18em] text-ink-3">LOCAL OMR</div>
      </div>
    </div>
  )
}
