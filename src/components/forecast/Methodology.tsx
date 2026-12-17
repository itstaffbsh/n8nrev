import type { ForecastInputs, ForecastValues } from '@/lib/forecast/types'
import { MONTH_SHORT } from '@/lib/dates'
import { formatCurrencyCompact, formatIsoDate, formatNumber, formatPercent } from '@/lib/format'

const month = (key: string) => `${MONTH_SHORT[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`
const x = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `×${formatNumber(v, 2)}`)

/** The system forecast, explained step by step with the actual numbers it used. */
export function Methodology({ inputs, system }: { inputs: ForecastInputs; system: ForecastValues }) {
  const { otb, lastYear: ly, recent, blend } = inputs
  const steps: { title: string; body: React.ReactNode }[] = [
    {
      title: 'Already on the books',
      body: (
        <>
          As of {formatIsoDate(inputs.asOf)} ({inputs.leadDays} days before the month starts): {formatNumber(otb.roomNights)} nights booked,
          {' '}{formatCurrencyCompact(otb.revenue)} revenue, {formatPercent(otb.occupancy)} of {formatNumber(inputs.bookableNights)} bookable nights.
        </>
      ),
    },
    {
      title: 'Expected pickup',
      body: (
        <>
          How much a month grows from {inputs.leadDays} days out until it ends:
          {ly && <> same month last year ({month(ly.month)}) went from {formatNumber(ly.otbRoomNightsAtLead)} to {formatNumber(ly.roomNights)} nights ({x(ly.pickup)});</>}
          {recent && <> recent months ({recent.months.map(month).join(', ')}) grew {x(recent.pickup)}.</>}
          {' '}Average pickup {x(blend.pickup)} → {formatNumber(otb.roomNights)} × {formatNumber(blend.pickup, 2)} = <b>{formatNumber(blend.roomNightsFromPickup)} nights</b>.
        </>
      ),
    },
    {
      title: 'Seasonal baseline',
      body:
        blend.occupancySeasonal === null ? (
          'Not enough history for a seasonal baseline; pickup only.'
        ) : (
          <>
            {ly ? <>Last year&apos;s occupancy for this month was {formatPercent(ly.occupancy)}</> : <>Recent occupancy was {formatPercent(recent?.occupancy ?? null)}</>}
            {recent?.occupancyTrend != null && <>, adjusted by this year&apos;s trend {x(recent.occupancyTrend)} (last 3 months vs a year earlier)</>}
            {' '}= {formatPercent(blend.occupancySeasonal)} of {formatNumber(inputs.bookableNights)} bookable nights = <b>{formatNumber(blend.roomNightsFromSeasonal)} nights</b>.
          </>
        ),
    },
    {
      title: 'Room nights',
      body: (
        <>
          {Math.round(blend.weightPickup * 100)}% pickup + {Math.round((1 - blend.weightPickup) * 100)}% seasonal = <b>{formatNumber(system.roomNights)} nights</b>
          {' '}({formatPercent(system.occupancy)} occupancy). Never below what is already booked, never above bookable nights.
        </>
      ),
    },
    {
      title: 'ADR and revenue',
      body: (
        <>
          {blend.adrSeasonal !== null && <>Last year&apos;s ADR adjusted for the price trend: {formatCurrencyCompact(blend.adrSeasonal)}. </>}
          {blend.adrOtb !== null && <>ADR of bookings already made: {formatCurrencyCompact(blend.adrOtb)}. </>}
          Blended ADR <b>{formatCurrencyCompact(system.adr)}</b> × {formatNumber(system.roomNights)} nights = <b>{formatCurrencyCompact(system.revenue)}</b> revenue.
        </>
      ),
    },
    {
      title: 'Reservations',
      body: (
        <>
          {formatNumber(system.roomNights)} nights ÷ average stay of {formatNumber(blend.avgStay, 1)} nights = <b>{formatNumber(system.reservations)} reservations</b>.
        </>
      ),
    },
  ]

  return (
    <div>
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-3 text-sm">
            <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-accent-strong/60 text-[11px] text-accent">{i + 1}</span>
            <div>
              <p className="font-bold">{s.title}</p>
              <p className="text-ink-muted">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 border-t border-line pt-3 text-xs text-ink-faint">
        Assumptions: villas stay bookable all month (owner blocks are not known yet); pickup ratios already include typical
        cancellations; trends are capped (occupancy ×0.85–1.20, ADR ×0.90–1.20) so one unusual period can&apos;t swing the forecast.
        Method {inputs.methodVersion}.
      </p>
    </div>
  )
}
