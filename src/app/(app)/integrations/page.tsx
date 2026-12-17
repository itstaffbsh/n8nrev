import type { Metadata } from 'next'
import { SyncButton } from '@/components/integrations/SyncButton'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { Notice } from '@/components/ui/Notice'
import { can } from '@/lib/auth/permissions'
import { formatDateTime, formatNumber } from '@/lib/format'
import { requirePermission } from '@/server/auth/session'
import { getDb } from '@/server/db/client'
import { getPriceLabsClient, listSyncRuns } from '@/server/integrations/pricelabs/sync'

export const metadata: Metadata = { title: 'Data sync' }

/** Where each dashboard field comes from once PriceLabs is connected. */
const FIELD_SOURCES: [string, string, string][] = [
  ['Villa name, bedrooms, city', 'PriceLabs listings', 'name, no_of_bedrooms, city_name'],
  ['Villa area', 'PriceLabs listing group', 'subgroup (or group). Set it in PriceLabs'],
  ['Reservations, dates, status', 'PriceLabs reservation data (from your PMS)', 'reservation_id, check_in, check_out, booking_status, cancelled_on'],
  ['Revenue', 'PriceLabs reservation data', 'rental_revenue (rows with "NA" are rejected)'],
  ['Booking date (lead time, pace)', 'PriceLabs reservation data', 'booked_date'],
  ['Booking source', 'PriceLabs reservation data, if the PMS sends it', 'booking_channel'],
  ['Guest country', 'Not available from PriceLabs', 'Needs the PMS directly; new rows show "Unknown"'],
  ['ADR, OCC, RevPAR, RNS, RSV, lead time', 'Calculated in this app', 'from the reservations above'],
]

const STATUS_TONE = { succeeded: 'good', partial: 'warn', failed: 'bad', running: 'accent' } as const

export default async function IntegrationsPage() {
  const user = await requirePermission('integrations:view')
  const runs = await listSyncRuns(await getDb())
  const mode = getPriceLabsClient().mode

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Data sync · PriceLabs</h1>
          <p className="text-xs text-ink-muted">Imports villas and reservations, validates every row, and logs each run.</p>
        </div>
        {can(user.role, 'integrations:manage') && <SyncButton />}
      </header>

      {mode === 'mock' ? (
        <Notice title="Running on dummy data">
          No PriceLabs API key is configured, so syncs use a built-in mock account in the real PriceLabs format. It includes
          a few new bookings, cancellations and deliberately broken rows, so you can see validation at work. Set
          PRICELABS_API_KEY on the server to connect a real account.
        </Notice>
      ) : (
        <Notice title="Connected to PriceLabs">Syncs read live data with the server-side API key.</Notice>
      )}

      <Card title="Sync history">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Sync runs</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs">
                {['Started', 'Status', 'Trigger', 'By', 'Fetched', 'New', 'Updated', 'Unchanged', 'Rejected'].map((h, i) => (
                  <th key={h} scope="col" className={`px-2 py-2 font-bold ${i >= 4 ? 'text-right' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {runs.length === 0 && (
                <tr><td colSpan={9} className="px-2 py-6 text-center text-ink-muted">No syncs yet.</td></tr>
              )}
              {runs.map((r) => (
                <tr key={r.id} className="border-b border-line/60 align-top">
                  <td className="px-2 py-2 whitespace-nowrap">{formatDateTime(r.startedAt)}</td>
                  <td className="px-2 py-2"><Badge tone={STATUS_TONE[r.status as keyof typeof STATUS_TONE] ?? 'neutral'}>{r.status}</Badge></td>
                  <td className="px-2 py-2 text-ink-muted">{r.trigger} · {r.mode}</td>
                  <td className="px-2 py-2 text-ink-muted">{r.triggeredBy ?? 'Scheduler'}</td>
                  <td className="px-2 py-2 text-right tabular">{formatNumber(r.listingsFetched)} villas · {formatNumber(r.reservationsFetched)} rows</td>
                  <td className="px-2 py-2 text-right tabular">{formatNumber(r.inserted)}</td>
                  <td className="px-2 py-2 text-right tabular">{formatNumber(r.updated)}</td>
                  <td className="px-2 py-2 text-right tabular">{formatNumber(r.unchanged)}</td>
                  <td className="px-2 py-2 text-right tabular">
                    {r.errors.length > 0 ? (
                      <details>
                        <summary className="cursor-pointer text-bad">{formatNumber(r.rejected)}{r.status === 'failed' ? ' · failed' : ''}</summary>
                        <ul className="mt-1 space-y-0.5 text-left text-xs text-ink-muted">
                          {r.errors.map((e, i) => <li key={i}><span className="text-ink">{e.id}</span>: {e.reason}</li>)}
                        </ul>
                      </details>
                    ) : formatNumber(r.rejected)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Where the data comes from" subtitle="Not every metric exists in PriceLabs. Some are calculated here, and some need the PMS.">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs">
                <th className="px-2 py-2 font-bold">Dashboard field</th>
                <th className="px-2 py-2 font-bold">Source</th>
                <th className="px-2 py-2 font-bold">PriceLabs field / note</th>
              </tr>
            </thead>
            <tbody>
              {FIELD_SOURCES.map(([field, source, note]) => (
                <tr key={field} className="border-b border-line/60">
                  <td className="px-2 py-2">{field}</td>
                  <td className={`px-2 py-2 ${source.startsWith('Not') ? 'text-bad' : 'text-ink-muted'}`}>{source}</td>
                  <td className="px-2 py-2 font-mono text-xs text-ink-muted">{note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
