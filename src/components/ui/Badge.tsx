import { ROLE_LABELS, type Role } from '@/lib/auth/permissions'
import { STATUS_LABELS, type ForecastStatus } from '@/lib/forecast/types'

type Tone = 'neutral' | 'accent' | 'good' | 'warn' | 'bad'

const TONES: Record<Tone, string> = {
  neutral: 'border-line-strong text-ink-muted',
  accent: 'border-accent-strong/60 text-accent',
  good: 'border-good/50 text-good',
  warn: 'border-[#fbb315]/50 text-[#fbb315]',
  bad: 'border-bad/50 text-bad',
}

export function Badge({ tone = 'neutral', children, title }: { tone?: Tone; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold ${TONES[tone]}`}>
      {children}
    </span>
  )
}

const STATUS_TONE: Record<ForecastStatus, { tone: Tone; icon: string }> = {
  draft: { tone: 'neutral', icon: '○' },
  under_review: { tone: 'warn', icon: '◔' },
  approved: { tone: 'good', icon: '✓' },
  overridden: { tone: 'bad', icon: '!' },
}

export function ForecastStatusBadge({ status }: { status: ForecastStatus }) {
  const s = STATUS_TONE[status]
  return (
    <Badge tone={s.tone}>
      <span aria-hidden>{s.icon}</span>
      {STATUS_LABELS[status]}
    </Badge>
  )
}

export function RoleBadge({ role }: { role: Role }) {
  return <Badge tone={role === 'super_admin' || role === 'admin' ? 'accent' : 'neutral'}>{ROLE_LABELS[role]}</Badge>
}
