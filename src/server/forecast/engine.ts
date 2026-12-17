import type { Reservation, Villa } from '@/lib/domain/types'
import { addMonths, dayParts, lastDayOfMonth, overlapDays, toDay, toIsoDate } from '@/lib/dates'
import type { ActualValues, BacktestRow, ForecastInputs, ForecastValues, MonthStats } from '@/lib/forecast/types'

/**
 * Monthly forecasting engine, "pickup + seasonal baseline" (method v1). Pure functions, no I/O.
 * Full explanation with a worked example: docs/FORECASTING.md.
 *
 * In short, for the target month:
 * 1. On the books (OTB): nights and revenue already booked as of today.
 * 2. Pickup: how much a month typically grows from the same number of days before it starts
 *    until it ends. Measured on the same month last year and on the last 3 completed months.
 *    Forecast A = OTB nights x pickup.
 * 3. Seasonal baseline: last year's occupancy for that month, adjusted by this year's trend
 *    (last 3 months vs the same 3 months a year earlier). Forecast B = that occupancy x bookable nights.
 * 4. Room nights = 60% A + 40% B, never below OTB and never above bookable nights.
 * 5. ADR = average of (last year's ADR x ADR trend) and the ADR of what is already booked.
 * 6. Revenue = room nights x ADR (never below OTB revenue). OCC = room nights / bookable nights.
 * 7. Reservations = room nights / average stay length.
 */

export const METHOD_VERSION = 'pickup-seasonal-v1'
const WEIGHT_PICKUP = 0.6
const WEIGHT_ADR_OTB = 0.5
const RECENT_MONTHS = 3
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export interface MonthRange {
  start: number
  end: number
  key: string
}

export function monthRange(monthStart: string): MonthRange {
  const start = toDay(monthStart)
  const { year, month } = dayParts(start)
  return { start, end: lastDayOfMonth(year, month), key: monthStart.slice(0, 7) }
}

export function shiftMonth(range: MonthRange, months: number): MonthRange {
  return monthRange(toIsoDate(addMonths(range.start, months)))
}

/** Was this reservation on the books at the end of `day`? (booked by then, not yet cancelled) */
function onBooksAt(r: Reservation, day: number): boolean {
  if (toDay(r.bookedAt) > day) return false
  return r.status === 'confirmed' || (r.cancelledAt !== null && toDay(r.cancelledAt) > day)
}

export interface Totals {
  roomNights: number
  revenue: number
}

/** Nights and revenue for stays in [start, end], as known at the end of `knownAt`. */
export function stayTotals(reservations: Reservation[], start: number, end: number, knownAt: number): Totals {
  let roomNights = 0
  let revenue = 0
  for (const r of reservations) {
    const checkIn = toDay(r.checkIn)
    if (checkIn > end) continue
    const nights = overlapDays(start, end, checkIn, toDay(r.checkOut) - 1)
    if (nights === 0 || !onBooksAt(r, knownAt)) continue
    roomNights += nights
    revenue += (r.revenue / r.nights) * nights
  }
  return { roomNights, revenue }
}

function checkIns(reservations: Reservation[], start: number, end: number, knownAt: number) {
  let count = 0
  let nights = 0
  for (const r of reservations) {
    const checkIn = toDay(r.checkIn)
    if (checkIn < start || checkIn > end || !onBooksAt(r, knownAt)) continue
    count += 1
    nights += r.nights
  }
  return { count, avgStay: count ? nights / count : null }
}

export function bookableNights(villas: Villa[], start: number, end: number): number {
  return villas.reduce(
    (sum, v) => sum + overlapDays(start, end, toDay(v.activeFrom), v.activeTo ? toDay(v.activeTo) : Number.MAX_SAFE_INTEGER),
    0,
  )
}

function stats(t: Totals, bookable: number): MonthStats {
  return {
    roomNights: t.roomNights,
    revenue: Math.round(t.revenue),
    occupancy: bookable ? (t.roomNights / bookable) * 100 : null,
    adr: t.roomNights ? t.revenue / t.roomNights : null,
  }
}

export interface SystemForecast {
  values: ForecastValues
  otb: ForecastInputs['otb']
  inputs: ForecastInputs
}

export function computeSystemForecast(villas: Villa[], reservations: Reservation[], targetMonth: string, asOf: string): SystemForecast {
  const target = monthRange(targetMonth)
  const asOfDay = toDay(asOf)
  const leadDays = target.start - asOfDay
  if (leadDays < 1) throw new Error('A forecast can only be made for a month that has not started yet')

  const dataStart = Math.min(...villas.map((v) => toDay(v.activeFrom)))
  const bookable = bookableNights(villas, target.start, target.end)

  // 1. On the books today.
  const otbTotals = stayTotals(reservations, target.start, target.end, asOfDay)
  const otb = { ...stats(otbTotals, bookable), reservations: checkIns(reservations, target.start, target.end, asOfDay).count }

  // 2a. Same month last year (only if fully inside the data).
  const ly = shiftMonth(target, -12)
  let lastYear: ForecastInputs['lastYear'] = null
  if (ly.start >= dataStart && ly.end <= asOfDay) {
    const final = stayTotals(reservations, ly.start, ly.end, asOfDay)
    const atLead = stayTotals(reservations, ly.start, ly.end, ly.start - leadDays)
    lastYear = {
      month: ly.key,
      ...stats(final, bookableNights(villas, ly.start, ly.end)),
      otbRoomNightsAtLead: atLead.roomNights,
      pickup: atLead.roomNights ? final.roomNights / atLead.roomNights : null,
      avgStay: checkIns(reservations, ly.start, ly.end, asOfDay).avgStay,
    }
  }

  // 2b. The last completed months (pooled, so one odd month has less influence).
  const recentRanges: MonthRange[] = []
  for (let m = shiftMonth(target, -1); recentRanges.length < RECENT_MONTHS && m.start >= dataStart; m = shiftMonth(m, -1)) {
    if (m.end <= asOfDay) recentRanges.push(m)
  }
  let recent: ForecastInputs['recent'] = null
  if (recentRanges.length) {
    let final: Totals = { roomNights: 0, revenue: 0 }
    let atLead = 0
    let bookableRecent = 0
    let lyFinal: Totals = { roomNights: 0, revenue: 0 }
    let lyBookable = 0
    let stayNights = 0
    let stayCount = 0
    for (const m of recentRanges) {
      const f = stayTotals(reservations, m.start, m.end, asOfDay)
      final = { roomNights: final.roomNights + f.roomNights, revenue: final.revenue + f.revenue }
      atLead += stayTotals(reservations, m.start, m.end, m.start - leadDays).roomNights
      bookableRecent += bookableNights(villas, m.start, m.end)
      const c = checkIns(reservations, m.start, m.end, asOfDay)
      stayCount += c.count
      stayNights += (c.avgStay ?? 0) * c.count
      const l = shiftMonth(m, -12)
      if (l.start >= dataStart) {
        const lf = stayTotals(reservations, l.start, l.end, asOfDay)
        lyFinal = { roomNights: lyFinal.roomNights + lf.roomNights, revenue: lyFinal.revenue + lf.revenue }
        lyBookable += bookableNights(villas, l.start, l.end)
      }
    }
    const recentStats = stats(final, bookableRecent)
    const lyStats = stats(lyFinal, lyBookable)
    recent = {
      months: recentRanges.map((m) => m.key).reverse(),
      ...recentStats,
      otbRoomNightsAtLead: atLead,
      pickup: atLead ? final.roomNights / atLead : null,
      // Trends are capped so one unusual period cannot swing the forecast wildly.
      occupancyTrend: recentStats.occupancy !== null && lyStats.occupancy ? clamp(recentStats.occupancy / lyStats.occupancy, 0.85, 1.2) : null,
      adrTrend: recentStats.adr !== null && lyStats.adr ? clamp(recentStats.adr / lyStats.adr, 0.9, 1.2) : null,
      avgStay: stayCount ? stayNights / stayCount : null,
    }
  }

  // 3. Blend.
  const pickups = [lastYear?.pickup, recent?.pickup].filter((p): p is number => p !== null && p !== undefined)
  const pickup = pickups.length ? clamp(pickups.reduce((a, b) => a + b, 0) / pickups.length, 1, 4) : 1
  const roomNightsFromPickup = otbTotals.roomNights * pickup

  const occupancySeasonal = lastYear?.occupancy != null ? lastYear.occupancy * (recent?.occupancyTrend ?? 1) : (recent?.occupancy ?? null)
  const roomNightsFromSeasonal = occupancySeasonal !== null ? (occupancySeasonal / 100) * bookable : null
  const weightPickup = roomNightsFromSeasonal === null ? 1 : WEIGHT_PICKUP
  const roomNights = Math.round(
    clamp(weightPickup * roomNightsFromPickup + (1 - weightPickup) * (roomNightsFromSeasonal ?? 0), otbTotals.roomNights, bookable),
  )

  const adrSeasonal = lastYear?.adr != null ? lastYear.adr * (recent?.adrTrend ?? 1) : (recent?.adr ?? null)
  const adrOtb = otb.adr
  const adrBlend =
    adrSeasonal !== null && adrOtb !== null ? WEIGHT_ADR_OTB * adrOtb + (1 - WEIGHT_ADR_OTB) * adrSeasonal : (adrOtb ?? adrSeasonal ?? 0)

  const revenue = Math.round(Math.max(roomNights * adrBlend, otbTotals.revenue))
  const adr = roomNights ? revenue / roomNights : 0
  const stayLengths = [lastYear?.avgStay, recent?.avgStay].filter((s): s is number => s !== null && s !== undefined)
  const avgStay = stayLengths.length ? stayLengths.reduce((a, b) => a + b, 0) / stayLengths.length : 3.5
  const reservationsForecast = Math.max(Math.round(roomNights / avgStay), otb.reservations)

  return {
    values: {
      roomNights,
      adr: Math.round(adr),
      reservations: reservationsForecast,
      revenue,
      occupancy: bookable ? (roomNights / bookable) * 100 : 0,
      bookableNights: bookable,
    },
    otb,
    inputs: {
      methodVersion: METHOD_VERSION,
      asOf,
      leadDays,
      bookableNights: bookable,
      otb,
      lastYear,
      recent,
      blend: {
        pickup,
        roomNightsFromPickup: Math.round(roomNightsFromPickup),
        roomNightsFromSeasonal: roomNightsFromSeasonal === null ? null : Math.round(roomNightsFromSeasonal),
        weightPickup,
        occupancySeasonal,
        adrSeasonal,
        adrOtb,
        weightAdrOtb: WEIGHT_ADR_OTB,
        avgStay,
      },
    },
  }
}

/** Actual results for a month as known on `asOf` (partial while the month is in progress). */
export function computeActual(villas: Villa[], reservations: Reservation[], targetMonth: string, asOf: string): ActualValues | null {
  const range = monthRange(targetMonth)
  const asOfDay = toDay(asOf)
  if (range.start > asOfDay) return null
  const end = Math.min(range.end, asOfDay)
  const s = stats(stayTotals(reservations, range.start, end, asOfDay), bookableNights(villas, range.start, end))
  return {
    ...s,
    reservations: checkIns(reservations, range.start, end, asOfDay).count,
    complete: range.end <= asOfDay,
    throughDate: toIsoDate(end),
  }
}

/** The next month that can be forecast: the month after the as-of date. */
export function nextForecastMonth(asOf: string): string {
  const { year, month } = dayParts(toDay(asOf))
  return toIsoDate(addMonths(toDay(`${year}-${String(month).padStart(2, '0')}-01`), 1))
}

/**
 * Method accuracy check: re-run the method for past months as if it were `leadDays` before each
 * month started (using only bookings known then), and compare with what actually happened.
 */
export function backtest(villas: Villa[], reservations: Reservation[], asOf: string, leadDays: number, months = 6): BacktestRow[] {
  const asOfDay = toDay(asOf)
  const rows: BacktestRow[] = []
  let m = shiftMonth(monthRange(nextForecastMonth(asOf)), -1)
  const dataStart = Math.min(...villas.map((v) => toDay(v.activeFrom)))
  while (rows.length < months && m.start - leadDays > dataStart) {
    if (m.end <= asOfDay) {
      const f = computeSystemForecast(villas, reservations, toIsoDate(m.start), toIsoDate(m.start - leadDays))
      const actual = stayTotals(reservations, m.start, m.end, asOfDay)
      rows.push({
        month: m.key,
        forecastRevenue: f.values.revenue,
        actualRevenue: Math.round(actual.revenue),
        revenueErrorPct: actual.revenue ? ((f.values.revenue - actual.revenue) / actual.revenue) * 100 : 0,
        forecastRoomNights: f.values.roomNights,
        actualRoomNights: actual.roomNights,
        roomNightsErrorPct: actual.roomNights ? ((f.values.roomNights - actual.roomNights) / actual.roomNights) * 100 : 0,
      })
    }
    m = shiftMonth(m, -1)
  }
  return rows.reverse()
}
