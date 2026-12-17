import type { ReactNode } from 'react'

interface NoticeProps {
  tone?: 'info' | 'warning' | 'error'
  title?: string
  children: ReactNode
}

const TONES = {
  info: { border: 'border-accent-strong/60', icon: 'i', iconClass: 'bg-accent-strong text-black' },
  warning: { border: 'border-[#fbb315]/60', icon: '!', iconClass: 'bg-[#fbb315] text-black' },
  error: { border: 'border-bad/60', icon: '!', iconClass: 'bg-bad text-black' },
} as const

/** Inline message (validation problems, empty periods, "coming soon"). Icon + text, never color alone. */
export function Notice({ tone = 'info', title, children }: NoticeProps) {
  const t = TONES[tone]
  return (
    <div role={tone === 'info' ? 'status' : 'alert'} className={`flex gap-3 rounded-lg border ${t.border} bg-surface p-3 text-sm`}>
      <span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${t.iconClass}`}>
        {t.icon}
      </span>
      <div>
        {title && <p className="font-bold text-ink">{title}</p>}
        <div className="text-ink-muted">{children}</div>
      </div>
    </div>
  )
}
