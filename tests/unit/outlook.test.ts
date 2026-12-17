import { describe, expect, it } from 'vitest'
import { computeOutlook, outlookTotals } from '@/server/forecast/outlook'
import { stay, villa } from '../fixtures'

const AS_OF = '2026-12-10'
const villas = [villa('A', { activeFrom: '2024-01-01' })]

describe('computeOutlook', () => {
  const reservations = [
    // Last year's January (2026): 5 nights on the books by 10 Dec 2025 (STLY), 3 more booked after.
    stay('A', '2026-01-05', '2026-01-10', 5_000_000, { bookedAt: '2025-11-01' }),
    stay('A', '2026-01-20', '2026-01-23', 3_000_000, { bookedAt: '2025-12-20' }),
    // This January (2027): 10 nights already on the books.
    stay('A', '2027-01-05', '2027-01-15', 12_000_000, { bookedAt: '2026-11-01' }),
  ]
  const outlook = computeOutlook(villas, reservations, AS_OF)
  const jan = outlook.months.find((m) => m.monthStart === '2027-01-01')!

  it('covers the as-of month and the 11 after it', () => {
    expect(outlook.months).toHaveLength(12)
    expect(outlook.months[0]).toMatchObject({ monthStart: '2026-12-01', inProgress: true })
    expect(outlook.months.at(-1)!.monthStart).toBe('2027-11-01')
  })

  it('measures pace and remaining pick-up against the same time last year', () => {
    expect(jan.otbRoomNights).toBe(10)
    expect(jan.stlyRoomNights).toBe(5)
    expect(jan.lyRoomNights).toBe(8)
    expect(jan.remainingLy).toBe(3)
    expect(jan.pace).toBe(2)
    // Pace is capped at 1.25; no pick-up in the last 28 days either year -> neutral trend.
    expect(jan.factors.pace).toBe(1.25)
    expect(jan.factors.trend).toBe(1)
    expect(jan.factors.demand).toBe(1)
  })

  it('keeps every forecast between the books and 97% of room available, inside its goal range', () => {
    for (const m of outlook.months) {
      expect(m.forecastRoomNights).toBeGreaterThanOrEqual(m.otbRoomNights)
      expect(m.forecastRoomNights).toBeLessThanOrEqual(Math.max(m.otbRoomNights, Math.ceil(m.roomAvailable * 0.97)))
      expect(m.goalLowRoomNights).toBeLessThanOrEqual(m.forecastRoomNights)
      expect(m.goalHighRoomNights).toBeGreaterThanOrEqual(m.forecastRoomNights)
      expect(m.forecastRevenue).toBeGreaterThanOrEqual(m.otbRevenue)
    }
  })

  it('totals add up the months', () => {
    const t = outlookTotals(outlook.months)
    expect(t.forecastRoomNights).toBe(outlook.months.reduce((s, m) => s + m.forecastRoomNights, 0))
    expect(t.otbRoomNights).toBe(10)
    expect(t.otbShare).toBeCloseTo((10 / t.forecastRoomNights) * 100)
  })
})
