import { describe, expect, it } from 'vitest'
import { toDay } from '@/lib/dates'
import { buildKpis, computeOtbChanges, computePeriodBreakdown, computePeriodStats, keyCountries } from '@/server/dashboard/metrics'
import { stay, villa } from '../fixtures'

const villas = [villa('A'), villa('B', { activeFrom: '2026-03-16' })]

describe('computePeriodStats', () => {
  it('splits a stay across months by night, with revenue spread evenly', () => {
    // 4 nights: 30 Mar, 31 Mar, 1 Apr, 2 Apr -> 2 in March, 2 in April.
    const r = [stay('A', '2026-03-30', '2026-04-03', 4_000_000, { bookedAt: '2026-03-01' })]
    const march = computePeriodStats(villas, r, '2026-03-01', '2026-03-31')
    const april = computePeriodStats(villas, r, '2026-04-01', '2026-04-30')
    expect(march.roomNights).toBe(2)
    expect(march.revenue).toBe(2_000_000)
    expect(april.roomNights).toBe(2)
    expect(april.revenue).toBe(2_000_000)
    // Booking metrics count the reservation once, in its check-in month.
    expect(march.reservations).toBe(1)
    expect(april.reservations).toBe(0)
    expect(march.leadTimeDaysTotal).toBe(29)
  })

  it('counts bookable nights only while a villa is live', () => {
    const s = computePeriodStats(villas, [], '2026-03-01', '2026-03-31')
    // Villa A: 31 nights; villa B goes live on 16 March: 16 nights.
    expect(s.bookableNights).toBe(31 + 16)
  })

  it("leaves blocked nights out of bookable nights (Guesty's occupancy rule)", () => {
    const blocked = [
      { villaId: 'A', night: '2026-03-05' }, // blocked: not bookable
      { villaId: 'A', night: '2026-03-06' }, // blocked: not bookable
      { villaId: 'A', night: '2026-03-10' }, // blocked but sold to a confirmed stay: still bookable
      { villaId: 'B', night: '2026-03-10' }, // before villa B went live: already not bookable
      { villaId: 'A', night: '2026-04-01' }, // outside the period
    ]
    const r = [stay('A', '2026-03-10', '2026-03-12', 2_000_000)]
    const s = computePeriodStats(villas, r, '2026-03-01', '2026-03-31', blocked)
    expect(s.bookableNights).toBe(31 + 16 - 2)
    expect(s.roomNights).toBe(2)

    const b = computePeriodBreakdown(villas, r, '2026-03-01', '2026-03-31', 'day', [], blocked)
    expect(b.bookableNights).toBe(s.bookableNights)
    // Villa A blocked on 5 March, villa B not live yet: 0 bookable nights that day.
    expect(b.trend.find((t) => t.key === '2026-3-5')!.bookableNights).toBe(0)
    expect(b.trend.find((t) => t.key === '2026-3-10')!.occupancy).toBe(100)
  })

  it('excludes cancelled stays from stay and booking metrics, but counts them as cancellations', () => {
    const r = [
      stay('A', '2026-03-10', '2026-03-12', 1_000_000),
      stay('A', '2026-03-20', '2026-03-25', 9_000_000, { status: 'cancelled', cancelledAt: '2026-03-01' }),
    ]
    const s = computePeriodStats(villas, r, '2026-03-01', '2026-03-31')
    expect(s.roomNights).toBe(2)
    expect(s.revenue).toBe(1_000_000)
    expect(s.reservations).toBe(1)
    expect(s.cancelled).toBe(1)
  })
})

describe('buildKpis', () => {
  const kpi = (list: ReturnType<typeof buildKpis>, key: string) => list.find((k) => k.key === key)!

  it('derives ADR, OCC, RevPAR and lead time from totals', () => {
    const cur = { revenue: 10_000_000, roomNights: 5, bookableNights: 20, reservations: 2, leadTimeDaysTotal: 30, cancelled: 2 }
    const prev = { revenue: 8_000_000, roomNights: 4, bookableNights: 20, reservations: 2, leadTimeDaysTotal: 20, cancelled: 0 }
    const k = buildKpis(cur, prev)
    expect(kpi(k, 'adr').value).toBe(2_000_000)
    expect(kpi(k, 'occupancy').value).toBe(25)
    expect(kpi(k, 'revpar').value).toBe(500_000)
    expect(kpi(k, 'leadTime').value).toBe(15)
    expect(kpi(k, 'cancellationRate').value).toBe(50)
    expect(kpi(k, 'revenue').change).toBe(25)
    // OCC change is in percentage points, not percent.
    expect(kpi(k, 'occupancy').changeUnit).toBe('pp')
    expect(kpi(k, 'occupancy').change).toBe(5)
  })

  it('returns null instead of dividing by zero', () => {
    const empty = { revenue: 0, roomNights: 0, bookableNights: 0, reservations: 0, leadTimeDaysTotal: 0, cancelled: 0 }
    const k = buildKpis(empty, empty)
    expect(kpi(k, 'adr').value).toBeNull()
    expect(kpi(k, 'occupancy').value).toBeNull()
    expect(kpi(k, 'revenue').change).toBeNull()
  })
})

describe('computePeriodBreakdown', () => {
  it('flags a partial month in the trend so it is not read as a drop', () => {
    const b = computePeriodBreakdown(villas, [], '2026-01-01', '2026-12-10', 'month', [])
    const dec = b.trend.at(-1)!
    expect(dec.label).toBe('Dec*')
    expect(dec.partialNote).toBe('1–10 Dec only')
    expect(b.trend[0]!.partialNote).toBeNull()
  })

  it('keeps key countries fixed and folds the rest into Other', () => {
    const r = [
      stay('A', '2026-03-01', '2026-03-03', 1, { guestCountry: 'Australia' }),
      stay('A', '2026-03-05', '2026-03-07', 1, { guestCountry: 'Japan' }),
      stay('A', '2026-03-09', '2026-03-11', 1, { guestCountry: 'Japan' }),
    ]
    const b = computePeriodBreakdown(villas, r, '2026-03-01', '2026-03-31', 'day', ['Australia', 'Germany'])
    expect(b.countries.map(({ name, count, colorIndex }) => ({ name, count, colorIndex }))).toEqual([
      { name: 'Australia', count: 1, colorIndex: 0 },
      { name: 'Other', count: 2, colorIndex: null },
    ])
    expect(b.countries[0]!.share).toBeCloseTo(100 / 3)
  })
})

describe('computeOtbChanges', () => {
  const d = (iso: string) => toDay(iso)

  it('adds nights on the booking date and removes them on the cancellation date', () => {
    const r = [
      stay('A', '2026-12-20', '2026-12-24', 4_000_000, { bookedAt: '2026-12-08' }),
      stay('A', '2026-12-26', '2026-12-28', 2_000_000, { bookedAt: '2026-11-01', status: 'cancelled', cancelledAt: '2026-12-09' }),
      // Booked and cancelled on the same day: nets to zero.
      stay('B', '2026-12-26', '2026-12-29', 3_000_000, { bookedAt: '2026-12-10', status: 'cancelled', cancelledAt: '2026-12-10' }),
    ]
    const days = computeOtbChanges(r, d('2026-12-01'), d('2026-12-31'), d('2026-12-08'), d('2026-12-10'))
    expect(days).toEqual([
      { roomNights: 4, revenue: 4_000_000 },
      { roomNights: -2, revenue: -2_000_000 },
      { roomNights: 0, revenue: 0 },
    ])
  })

  it('counts only the nights inside the stay window', () => {
    // 4 nights: 30, 31 Dec 2026 and 1, 2 Jan 2027 -> 2 nights in the 2026 window.
    const r = [stay('A', '2026-12-30', '2027-01-03', 4_000_000, { bookedAt: '2026-12-10' })]
    const days = computeOtbChanges(r, d('2026-01-01'), d('2026-12-31'), d('2026-12-10'), d('2026-12-10'))
    expect(days).toEqual([{ roomNights: 2, revenue: 2_000_000 }])
  })
})

describe('keyCountries', () => {
  it('ranks confirmed reservations by country and ignores "Others"', () => {
    const r = [
      stay('A', '2026-01-01', '2026-01-02', 1, { guestCountry: 'Japan' }),
      stay('A', '2026-01-03', '2026-01-04', 1, { guestCountry: 'Japan' }),
      stay('A', '2026-01-05', '2026-01-06', 1, { guestCountry: 'Others' }),
      stay('A', '2026-01-07', '2026-01-08', 1, { guestCountry: 'France', status: 'cancelled', cancelledAt: '2026-01-01' }),
      stay('A', '2026-01-09', '2026-01-10', 1, { guestCountry: 'Australia' }),
    ]
    expect(keyCountries(r)).toEqual(['Japan', 'Australia'])
  })
})
