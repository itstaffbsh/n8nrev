import { describe, expect, it } from 'vitest'
import { deriveValues } from '@/lib/forecast/types'
import { backtest, computeActual, computeSystemForecast, nextForecastMonth } from '@/server/forecast/engine'
import { generateDummyDataset } from '@/server/data/dummy/generator'
import { stay, villa } from '../fixtures'

describe('computeSystemForecast', () => {
  const villas = [villa('A', { activeFrom: '2026-12-01' })]

  it('uses only bookings known on the as-of date (booked later, or cancelled before, do not count)', () => {
    const r = [
      stay('A', '2027-01-05', '2027-01-08', 3_000_000, { bookedAt: '2026-11-01' }), // known: 3 nights
      stay('A', '2027-01-10', '2027-01-12', 2_000_000, { bookedAt: '2026-12-20' }), // booked after as-of
      stay('A', '2027-01-15', '2027-01-20', 5_000_000, { bookedAt: '2026-11-01', status: 'cancelled', cancelledAt: '2026-12-01' }),
      stay('A', '2027-01-22', '2027-01-24', 2_000_000, { bookedAt: '2026-11-01', status: 'cancelled', cancelledAt: '2026-12-15' }), // still on the books on 10 Dec
    ]
    const f = computeSystemForecast(villas, r, '2027-01-01', '2026-12-10')
    expect(f.otb.roomNights).toBe(5)
    expect(f.otb.revenue).toBe(5_000_000)
    expect(f.otb.reservations).toBe(2)
  })

  it('without history falls back to on-the-books, never below OTB nor above bookable nights', () => {
    const r = [stay('A', '2027-01-05', '2027-01-08', 3_000_000, { bookedAt: '2026-11-01' })]
    const f = computeSystemForecast(villas, r, '2027-01-01', '2026-12-10')
    expect(f.inputs.lastYear).toBeNull()
    expect(f.values.roomNights).toBeGreaterThanOrEqual(f.otb.roomNights)
    expect(f.values.roomNights).toBeLessThanOrEqual(31)
    expect(f.values.revenue).toBeGreaterThanOrEqual(3_000_000)
  })

  it('refuses a month that has already started', () => {
    expect(() => computeSystemForecast(villas, [], '2026-12-01', '2026-12-10')).toThrow(/not started/)
  })

  it('is internally consistent on the demo dataset', () => {
    const data = generateDummyDataset('2026-12-10')
    const f = computeSystemForecast(data.villas, data.reservations, '2027-01-01', '2026-12-10')
    const v = f.values
    expect(f.inputs.leadDays).toBe(22)
    // ADR is rounded to whole rupiah, so revenue = RNS x ADR within half a rupiah per night.
    expect(Math.abs(v.revenue - v.roomNights * v.adr)).toBeLessThanOrEqual(v.roomNights / 2)
    expect(v.occupancy).toBeCloseTo((v.roomNights / v.bookableNights) * 100)
    expect(v.roomNights).toBeGreaterThanOrEqual(f.otb.roomNights)
    expect(f.inputs.blend.pickup).toBeGreaterThanOrEqual(1)
  })
})

describe('backtest', () => {
  it('stays within ±15% revenue error on the demo data', () => {
    const data = generateDummyDataset('2026-12-10')
    const rows = backtest(data.villas, data.reservations, '2026-12-10', 22)
    expect(rows).toHaveLength(6)
    expect(rows.at(-1)!.month).toBe('2026-11')
    for (const r of rows) expect(Math.abs(r.revenueErrorPct)).toBeLessThan(15)
  })
})

describe('helpers', () => {
  it('nextForecastMonth is the month after the as-of date', () => {
    expect(nextForecastMonth('2026-12-10')).toBe('2027-01-01')
    expect(nextForecastMonth('2026-01-31')).toBe('2026-02-01')
  })

  it('computeActual marks an in-progress month as incomplete', () => {
    const a = computeActual([villa('A')], [], '2026-12-01', '2026-12-10')!
    expect(a.complete).toBe(false)
    expect(a.throughDate).toBe('2026-12-10')
    expect(computeActual([villa('A')], [], '2027-01-01', '2026-12-10')).toBeNull()
  })

  it('deriveValues recomputes revenue and occupancy from edited inputs', () => {
    const v = deriveValues({ roomNights: 100, adr: 2_000_000, reservations: 30 }, 400)
    expect(v).toMatchObject({ revenue: 200_000_000, occupancy: 25, bookableNights: 400 })
  })
})
