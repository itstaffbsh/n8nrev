import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { z } from 'zod'
import { VersionBarChart, type VersionBar } from '@/components/charts/VersionBarChart'
import { CommentForm } from '@/components/forecast/CommentForm'
import { ForecastActions } from '@/components/forecast/ForecastActions'
import { Methodology } from '@/components/forecast/Methodology'
import { Badge, ForecastStatusBadge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import type { ForecastRevision, TimelineItem } from '@/lib/forecast/types'
import { STATUS_LABELS, type ForecastStatus } from '@/lib/forecast/types'
import { formatCurrencyCompact, formatDateTime, formatIsoDate, formatNumber, formatPercent, formatSignedPercent } from '@/lib/format'
import { requirePermission } from '@/server/auth/session'
import { getDb } from '@/server/db/client'
import { getForecastDetail } from '@/server/forecast/service'

export const metadata: Metadata = { title: 'Forecast' }

type MetricKey = 'revenue' | 'roomNights' | 'occupancy' | 'adr' | 'reservations'
const METRICS: { key: MetricKey; label: string; format: (v: number | null | undefined) => string }[] = [
  { key: 'revenue', label: 'Revenue', format: (v) => formatCurrencyCompact(v ?? null) },
  { key: 'roomNights', label: 'Room nights', format: (v) => formatNumber(v ?? null) },
  { key: 'occupancy', label: 'Occupancy', format: (v) => formatPercent(v ?? null) },
  { key: 'adr', label: 'ADR', format: (v) => formatCurrencyCompact(v ?? null) },
  { key: 'reservations', label: 'Reservations', format: (v) => formatNumber(v ?? null) },
]

const KIND_LABEL: Record<ForecastRevision['kind'], string> = { system: 'System', adjustment: 'Adjustment', override: 'Override' }

function eventText(e: Extract<TimelineItem, { type: 'event' }>): string {
  const rev = e.revisionNo ? ` (rev ${e.revisionNo})` : ''
  switch (e.kind) {
    case 'generated': return `generated the system forecast${rev}`
    case 'adjusted': return `adjusted the forecast${rev}`
    case 'submitted': return `submitted for review${rev}`
    case 'approved': return `approved${rev}`
    case 'returned': return 'returned it to draft'
    case 'overridden': return `overrode the approved forecast${rev}`
    default: return e.kind
  }
}

export default async function ForecastDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('forecast:view')
  if (user.areaAccess) redirect('/forecast')
  const id = z.string().uuid().safeParse((await params).id)
  if (!id.success) notFound()
  const f = await getForecastDetail(await getDb(), user, id.data)
  if (!f) notFound()

  const columns: { key: string; label: string; sub: string; values: Partial<Record<MetricKey, number | null>> | null }[] = [
    { key: 'actual', label: 'Actual', sub: f.actual ? (f.actual.complete ? 'final' : `to ${formatIsoDate(f.actual.throughDate)}`) : 'month not started', values: f.actual },
    { key: 'otb', label: 'On the books', sub: `as of ${formatIsoDate(f.asOfDate)}`, values: f.otb },
    { key: 'system', label: 'System forecast', sub: 'rev 1', values: f.system },
    { key: 'current', label: 'Current', sub: `rev ${f.current.revisionNo} · ${KIND_LABEL[f.current.kind]}`, values: f.current.values },
    { key: 'approved', label: 'Latest approved', sub: f.approved ? `rev ${f.approved.revisionNo}` : 'not approved yet', values: f.approved?.values ?? null },
  ]

  const bars: VersionBar[] = [
    { label: 'On the books', value: f.otb.revenue },
    { label: 'System forecast', value: f.system.revenue },
    ...(f.current.revisionNo !== 1 ? [{ label: `Current (rev ${f.current.revisionNo})`, value: f.current.values.revenue }] : []),
    ...(f.approved && f.approved.id !== f.current.id ? [{ label: `Approved (rev ${f.approved.revisionNo})`, value: f.approved.values.revenue }] : []),
    ...(f.actual ? [{ label: f.actual.complete ? 'Actual' : 'Actual to date', value: f.actual.revenue, note: f.actual.complete ? undefined : `through ${formatIsoDate(f.actual.throughDate)}` }] : []),
  ]

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <Link href="/forecast" className="text-xs text-accent hover:underline">← All forecasts</Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-bold">{f.monthLabel}</h1>
            <ForecastStatusBadge status={f.status} />
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Generated {formatDateTime(f.createdAt)} by {f.createdBy ?? 'system'}
            {f.submittedBy && f.status === 'under_review' && ` · Submitted by ${f.submittedBy}`}
          </p>
          <p className="mt-1 text-sm">
            {f.approved ? (
              <>
                <span className="text-good">✓</span> Latest approved: <b>rev {f.approved.revisionNo}</b> · {formatCurrencyCompact(f.approved.values.revenue)}
                {f.approved.id !== f.current.id && <span className="text-ink-muted"> (the current version differs and is not approved)</span>}
              </>
            ) : (
              <span className="text-ink-muted">No approved version yet.</span>
            )}
          </p>
        </div>
        <ForecastActions forecastId={f.id} currentRevisionId={f.current.id} current={f.current.values} system={f.system} actions={f.actions} />
      </header>

      <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
        <Card title="Forecast vs actual" subtitle="Each column is a separate version; the system forecast is never changed">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Forecast versions compared by metric</caption>
              <thead>
                <tr className="border-b border-line text-left">
                  <th scope="col" className="py-2 pr-3 font-bold">Metric</th>
                  {columns.map((c) => (
                    <th key={c.key} scope="col" className={`px-3 py-2 text-right font-bold ${c.key === 'current' ? 'text-accent' : ''}`}>
                      {c.label}
                      <span className="block text-[11px] font-normal text-ink-faint">{c.sub}</span>
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-2 text-right font-bold">Current vs system</th>
                </tr>
              </thead>
              <tbody>
                {METRICS.map((m) => {
                  const cur = f.current.values[m.key]
                  const sys = f.system[m.key]
                  const diff = m.key === 'occupancy' ? cur - sys : sys ? ((cur - sys) / sys) * 100 : null
                  return (
                    <tr key={m.key} className="border-b border-line/60">
                      <th scope="row" className="py-2 pr-3 text-left font-normal text-ink-muted">{m.label}</th>
                      {columns.map((c) => (
                        <td key={c.key} className={`px-3 py-2 text-right tabular ${c.key === 'current' ? 'font-bold' : ''} ${c.values ? '' : 'text-ink-faint'}`}>
                          {c.values ? m.format(c.values[m.key]) : '–'}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-right tabular text-ink-muted">
                        {diff === null || Math.abs(diff) < 0.05 ? '–' : m.key === 'occupancy' ? `${diff > 0 ? '+' : ''}${formatNumber(diff, 1)} pp` : formatSignedPercent(diff)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Revenue by version">
          <VersionBarChart data={bars} />
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="How the system forecast was calculated">
          <Methodology inputs={f.inputs} system={f.system} />
        </Card>

        <Card title="Activity & comments" subtitle="Every change, approval and comment, oldest first">
          <ol className="space-y-3">
            {f.timeline.map((item) => (
              <li key={`${item.type}-${item.id}`} className="border-l-2 border-line-strong pl-3 text-sm">
                <p>
                  <b>{item.actor ?? 'System'}</b>{' '}
                  {item.type === 'comment' ? <span className="text-ink-muted">commented</span> : <span className="text-ink-muted">{eventText(item)}</span>}
                  {item.type === 'event' && item.toStatus && item.fromStatus !== item.toStatus && (
                    <span className="ml-2"><Badge>{STATUS_LABELS[item.toStatus as ForecastStatus]}</Badge></span>
                  )}
                </p>
                {item.type === 'comment' && <p className="mt-0.5 whitespace-pre-wrap">{item.body}</p>}
                {item.type === 'event' && item.note && <p className="mt-0.5 whitespace-pre-wrap text-ink-muted">“{item.note}”</p>}
                <p className="text-[11px] text-ink-faint">{formatDateTime(item.at)}</p>
              </li>
            ))}
          </ol>
          {f.actions.comment && <CommentForm forecastId={f.id} />}
        </Card>
      </div>

      <Card title="Revision history" subtitle="Every version is kept. Revenue and occupancy are calculated from room nights and ADR.">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Forecast revisions</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs">
                {['Rev', 'Type', 'Room nights', 'ADR', 'Revenue', 'OCC', 'RSV', 'Reason', 'By', 'When'].map((h) => (
                  <th key={h} scope="col" className={`px-2 py-2 font-bold ${['Room nights', 'ADR', 'Revenue', 'OCC', 'RSV'].includes(h) ? 'text-right' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...f.revisions].reverse().map((r) => (
                <tr key={r.id} className="border-b border-line/60 align-top">
                  <td className="px-2 py-2 tabular">
                    {r.revisionNo}
                    {r.id === f.current.id && <span className="ml-1 text-[10px] text-accent">current</span>}
                    {r.id === f.approved?.id && <span className="ml-1 text-[10px] text-good">approved</span>}
                  </td>
                  <td className="px-2 py-2">{KIND_LABEL[r.kind]}</td>
                  <td className="px-2 py-2 text-right tabular">{formatNumber(r.values.roomNights)}</td>
                  <td className="px-2 py-2 text-right tabular">{formatCurrencyCompact(r.values.adr)}</td>
                  <td className="px-2 py-2 text-right tabular">{formatCurrencyCompact(r.values.revenue)}</td>
                  <td className="px-2 py-2 text-right tabular">{formatPercent(r.values.occupancy)}</td>
                  <td className="px-2 py-2 text-right tabular">{formatNumber(r.values.reservations)}</td>
                  <td className="max-w-80 px-2 py-2 text-ink-muted">{r.reason ?? 'Calculated by the system'}</td>
                  <td className="px-2 py-2 whitespace-nowrap">{r.createdBy ?? 'System'}</td>
                  <td className="px-2 py-2 whitespace-nowrap text-ink-muted">{formatDateTime(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
