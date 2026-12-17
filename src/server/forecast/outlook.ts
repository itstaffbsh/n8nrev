import type { Reservation, Villa } from '@/lib/domain/types'
import { MONTH_SHORT, addMonths, dayOf, dayParts, toDay, toIsoDate } from '@/lib/dates'
import type { ForecastOutlook, OutlookMonth, OutlookTotals } from '@/lib/forecast/types'
import { bookableNights, monthRange, shiftMonth, stayTotals, type MonthRange, type Totals } from './engine'

/**
 * Rolling 12-month outlook ("forecast goal" method from the prototype). Pure functions, no I/O.
 *
 * It complements the monthly workflow forecast (engine.ts, one month ahead, approved by people):
 * this one covers the as-of month and the 11 after it, so the team sees where the year is heading.
 *
 * Per month:
 * 1. Remaining pick-up last year = last year's final room nights − what was on the books at the
 *    same date last year (STLY). That is how much still came in from this point on.
 * 2. That amount × a blend of three factors, each capped 0.8–1.25:
 *    pace (OTB ÷ STLY, 40%), pick-up trend (last 28 days ÷ same 28 days last year, 30%) and
 *    market demand (30%; neutral 1.0 while no market data is connected).
 *    Pick-up forecast = OTB + remaining × blended factor.
 * 3. Seasonal forecast = the month's average occupancy over the last 2 years × this year's level
 *    (completed months this year vs their 2-year average) × room available.
 * 4. Room nights = mix of both. The seasonal weight grows with distance (15% → 60%), because a far
 *    month has little on the books yet. Never below OTB, never above 97% of room available.
 * 5. ADR of the remaining pick-up = last year's ADR × this year's ADR growth. Revenue = OTB revenue +
 *    remaining nights × that ADR.
 * 6. Goal range = OTB + remaining pick-up × 85% (low) / 115% (high).
 */

export const OUTLOOK_MONTHS = 12
const W_PACE = 0.4
const W_TREND = 0.3
const W_DEMAND = 0.3
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

export function computeOutlook(villas: Villa[], reservations: Reservation[], asOf: string, horizon = OUTLOOK_MONTHS): ForecastOutlook {
  const asOfDay = toDay(asOf)
  const stlyDay = addMonths(asOfDay, -12)
  const { year: ty, month: tm } = dayParts(asOfDay)
  const dataStart = Math.min(...villas.map((v) => toDay(v.activeFrom)))

  // Final results of a past month, as known today (cached: seasonality asks for the same months often).
  const finals = new Map<string, { totals: Totals; bookable: number } | null>()
  const finalOf = (r: MonthRange) => {
    if (!finals.has(r.key)) {
      finals.set(r.key, r.start >= dataStart && r.end < asOfDay ? { totals: stayTotals(reservations, r.start, r.end, asOfDay), bookable: bookableNights(villas, r.start, r.end) } : null)
    }
    return finals.get(r.key)!
  }
  const monthOf = (year: number, month: number) => monthRange(toIsoDate(dayOf(year, month, 1)))
  const occOf = (year: number, month: number) => {
    const f = finalOf(monthOf(year, month))
    return f && f.bookable ? f.totals.roomNights / f.bookable : null
  }

  // Seasonality: each calendar month's average occupancy over the last 2 full years.
  const seasonalOcc = (month: number) => mean([ty - 2, ty - 1].map((y) => occOf(y, month)).filter((v): v is number => v !== null))
  const seasonal = Array.from({ length: 12 }, (_, i) => seasonalOcc(i + 1))
  const seasonalAvg = mean(seasonal.filter((v): v is number => v !== null))

  // This year's level vs that seasonal average, and ADR growth, from months completed this year.
  const done = Array.from({ length: tm - 1 }, (_, i) => i + 1).filter((m) => occOf(ty, m) !== null && seasonal[m - 1] !== null)
  const levelNow = mean(done.map((m) => occOf(ty, m)!))
  const levelBase = mean(done.map((m) => seasonal[m - 1]!))
  const level = levelNow !== null && levelBase ? levelNow / levelBase : 1
  const sumDone = (year: number) =>
    done.reduce(
      (acc, m) => {
        const f = finalOf(monthOf(year, m))
        return f ? { roomNights: acc.roomNights + f.totals.roomNights, revenue: acc.revenue + f.totals.revenue } : acc
      },
      { roomNights: 0, revenue: 0 },
    )
  const thisYear = sumDone(ty)
  const lastYear = sumDone(ty - 1)
  const adrYoY = thisYear.roomNights && lastYear.roomNights && lastYear.revenue ? thisYear.revenue / thisYear.roomNights / (lastYear.revenue / lastYear.roomNights) - 1 : 0

  const months: OutlookMonth[] = []
  for (let k = 0; k < horizon; k += 1) {
    const r = shiftMonth(monthOf(ty, tm), k)
    const { year, month } = dayParts(r.start)
    const avail = bookableNights(villas, r.start, r.end)
    const otb = stayTotals(reservations, r.start, r.end, asOfDay)
    const otb28 = stayTotals(reservations, r.start, r.end, asOfDay - 28)

    const lyRange = shiftMonth(r, -12)
    const lyFinal = finalOf(lyRange)
    const stly = lyRange.start >= dataStart ? stayTotals(reservations, lyRange.start, lyRange.end, stlyDay) : { roomNights: 0, revenue: 0 }
    const stly28 = lyRange.start >= dataStart ? stayTotals(reservations, lyRange.start, lyRange.end, stlyDay - 28) : { roomNights: 0, revenue: 0 }

    const remainingLy = lyFinal ? Math.max(0, lyFinal.totals.roomNights - stly.roomNights) : 0
    const pace = stly.roomNights > 0 ? otb.roomNights / stly.roomNights : null
    const pickup28 = otb.roomNights - otb28.roomNights
    const lyPickup28 = stly.roomNights - stly28.roomNights
    const factors = {
      pace: clamp(pace ?? 1, 0.8, 1.25),
      trend: clamp((pickup28 + 1) / (lyPickup28 + 1), 0.8, 1.25),
      demand: 1,
      seasonWeight: 0,
    }

    const seasonOcc = seasonal[month - 1] ?? null
    const seasonRoomNights = seasonOcc !== null ? seasonOcc * level * avail : null
    const daysAhead = Math.max(1, r.start + 14 - asOfDay)
    factors.seasonWeight = seasonRoomNights === null ? 0 : clamp(daysAhead / 300, 0.15, 0.6)

    const pickupRoomNights = otb.roomNights + remainingLy * (W_PACE * factors.pace + W_TREND * factors.trend + W_DEMAND * factors.demand)
    const blended = (1 - factors.seasonWeight) * pickupRoomNights + factors.seasonWeight * (seasonRoomNights ?? 0)
    const forecastRoomNights = Math.round(Math.max(otb.roomNights, Math.min(avail * 0.97, blended)))

    const otbAdr = otb.roomNights ? otb.revenue / otb.roomNights : 0
    const lyAdr = lyFinal && lyFinal.totals.roomNights ? lyFinal.totals.revenue / lyFinal.totals.roomNights : otbAdr
    const remainingAdr = lyAdr * (1 + adrYoY) * (1 + (factors.demand - 1) * 0.5)
    const remaining = forecastRoomNights - otb.roomNights
    const forecastRevenue = Math.round(otb.revenue + remaining * remainingAdr)
    const highRoomNights = Math.min(avail, otb.roomNights + remaining * 1.15)

    months.push({
      monthStart: toIsoDate(r.start),
      label: `${MONTH_SHORT[month - 1]} ${year}`,
      inProgress: k === 0 && r.start <= asOfDay,
      roomAvailable: avail,
      otbRoomNights: otb.roomNights,
      otbRevenue: Math.round(otb.revenue),
      stlyRoomNights: stly.roomNights,
      pace,
      pickup28,
      lyPickup28,
      demandIndex: null,
      seasonIndex: seasonOcc !== null && seasonalAvg ? seasonOcc / seasonalAvg : null,
      factors,
      remainingLy,
      forecastRoomNights,
      forecastRevenue,
      forecastOccupancy: avail ? (forecastRoomNights / avail) * 100 : null,
      forecastAdr: forecastRoomNights ? forecastRevenue / forecastRoomNights : null,
      forecastRevpar: avail ? forecastRevenue / avail : null,
      goalLowRoomNights: Math.round(otb.roomNights + remaining * 0.85),
      goalHighRoomNights: Math.round(highRoomNights),
      goalLowRevenue: Math.round(otb.revenue + remaining * 0.85 * remainingAdr),
      goalHighRevenue: Math.round(otb.revenue + (highRoomNights - otb.roomNights) * remainingAdr),
      lyRoomNights: lyFinal?.totals.roomNights ?? null,
      lyRevenue: lyFinal ? Math.round(lyFinal.totals.revenue) : null,
      lyRoomAvailable: lyFinal?.bookable ?? null,
    })
  }

  return { asOf, months, totals: outlookTotals(months), level, adrYoY }
}

export function outlookTotals(months: OutlookMonth[]): OutlookTotals {
  const sum = (pick: (m: OutlookMonth) => number | null) => months.reduce((a, m) => a + (pick(m) ?? 0), 0)
  const rn = sum((m) => m.forecastRoomNights)
  const rev = sum((m) => m.forecastRevenue)
  const avail = sum((m) => m.roomAvailable)
  const lyRn = sum((m) => m.lyRoomNights)
  const lyRev = sum((m) => m.lyRevenue)
  const lyAvail = sum((m) => m.lyRoomAvailable)
  const otb = sum((m) => m.otbRoomNights)
  return {
    forecastRoomNights: rn,
    forecastRevenue: rev,
    forecastOccupancy: avail ? (rn / avail) * 100 : null,
    forecastAdr: rn ? rev / rn : null,
    forecastRevpar: avail ? rev / avail : null,
    lyRoomNights: lyRn,
    lyRevenue: lyRev,
    lyOccupancy: lyAvail ? (lyRn / lyAvail) * 100 : null,
    lyAdr: lyRn ? lyRev / lyRn : null,
    lyRevpar: lyAvail ? lyRev / lyAvail : null,
    revenueChange: lyRev ? (rev / lyRev - 1) * 100 : null,
    otbRoomNights: otb,
    otbShare: rn ? (otb / rn) * 100 : null,
  }
}
