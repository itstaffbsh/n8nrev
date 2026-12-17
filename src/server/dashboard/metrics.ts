import 'server-only'
import type { BlockedNight, Reservation, Villa } from '@/lib/domain/types'
import type { AreaRow, CountryRow, KpiValue, ShareRow, TrendPoint, VillaRankRow } from '@/lib/dashboard/types'
import { MONTH_SHORT, dayParts, overlapDays, toDay } from '@/lib/dates'

/**
 * Business metric calculations. Pure functions: same inputs -> same outputs, no I/O.
 *
 * Attribution rules (see docs/METRICS.md):
 * - Stay metrics (Revenue, RNS, ADR, OCC, RevPAR, villa rankings, area revenue) are counted per
 *   NIGHT STAYED inside the period. A stay spanning two months is split between them, with revenue
 *   spread evenly across its nights.
 * - Booking metrics (RSV, Lead Time, Source and Country mix, Cancellation rate) are counted per
 *   reservation by CHECK-IN date, so each reservation is counted exactly once.
 * - Cancelled reservations never count toward stay or booking metrics; they only feed the
 *   cancellation rate.
 * - Bookable nights = nights each villa was live (activeFrom..activeTo) inside the period, minus
 *   its blocked nights (manual blocks, owner stays, …). This is Guesty's occupancy rule:
 *   occupancy = booked days ÷ bookable days, and blocked days are not bookable. A blocked night
 *   that a confirmed stay occupies still counts as bookable (it was sold).
 * - Pick-up (computeOtbChanges) is the exception: it is counted by BOOKING / CANCELLATION date and
 *   includes reservations cancelled later, because they were on the books until cancelled.
 */

export interface PeriodStats {
  revenue: number
  roomNights: number
  bookableNights: number
  reservations: number
  leadTimeDaysTotal: number
  cancelled: number
}

export interface PeriodBreakdown extends PeriodStats {
  trend: TrendPoint[]
  sources: ShareRow[]
  countries: CountryRow[]
  topVillasByRevenue: VillaRankRow[]
  topVillasByRoomNights: VillaRankRow[]
  revenueByArea: AreaRow[]
}

interface Bucket {
  key: string
  label: string
  start: number
  end: number
  revenue: number
  roomNights: number
  bookableNights: number
}

const KEY_COUNTRY_COUNT = 7

/**
 * The guest countries that get their own slice and color: the top markets across the WHOLE
 * dataset (not the filtered view), so a country keeps the same color under every filter.
 */
export function keyCountries(reservations: Reservation[]): string[] {
  const counts = new Map<string, number>()
  for (const r of reservations) {
    if (r.status === 'confirmed' && r.guestCountry !== 'Others') counts.set(r.guestCountry, (counts.get(r.guestCountry) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, KEY_COUNTRY_COUNT)
    .map(([name]) => name)
}

function buildBuckets(start: number, end: number, granularity: 'day' | 'month'): { buckets: Bucket[]; indexOfDay: Int32Array } {
  const buckets: Bucket[] = []
  const indexOfDay = new Int32Array(end - start + 1)
  const multiYear = dayParts(start).year !== dayParts(end).year

  for (let day = start; day <= end; day += 1) {
    const { year, month, date } = dayParts(day)
    const key = granularity === 'month' ? `${year}-${String(month).padStart(2, '0')}` : `${year}-${month}-${date}`
    const last = buckets[buckets.length - 1]
    if (!last || last.key !== key) {
      const monthLabel = multiYear ? `${MONTH_SHORT[month - 1]} ${String(year).slice(2)}` : MONTH_SHORT[month - 1]!
      buckets.push({
        key,
        label: granularity === 'month' ? monthLabel : `${date} ${MONTH_SHORT[month - 1]}`,
        start: day,
        end: day,
        revenue: 0,
        roomNights: 0,
        bookableNights: 0,
      })
    } else {
      last.end = day
    }
    indexOfDay[day - start] = buckets.length - 1
  }
  return { buckets, indexOfDay }
}

function villaLiveRange(villa: Villa): [number, number] {
  return [toDay(villa.activeFrom), villa.activeTo ? toDay(villa.activeTo) : Number.MAX_SAFE_INTEGER]
}

function toShareRows(counts: Map<string, number>, total: number): ShareRow[] {
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count, share: total ? (count / total) * 100 : 0 }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

function topN(values: Map<string, number>, villasById: Map<string, Villa>, n: number): VillaRankRow[] {
  return [...values.entries()]
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([villaId, value]) => {
      const villa = villasById.get(villaId)!
      return { villaId, name: villa.name, area: villa.area, bedrooms: villa.bedrooms, value }
    })
}

/**
 * Day numbers of the blocked nights that come off bookable supply in [start, end]: nights of the
 * given villas, while the villa was live, that no confirmed reservation occupies. One entry per
 * villa-night.
 */
function unbookableDays(villas: Villa[], reservations: Reservation[], blocked: BlockedNight[], start: number, end: number): number[] {
  if (blocked.length === 0) return []
  const liveRange = new Map(villas.map((v) => [v.id, villaLiveRange(v)]))
  const candidates: { villaId: string; day: number }[] = []
  for (const b of blocked) {
    const range = liveRange.get(b.villaId)
    if (!range) continue
    const day = toDay(b.night)
    if (day < start || day > end || day < range[0] || day > range[1]) continue
    candidates.push({ villaId: b.villaId, day })
  }
  if (candidates.length === 0) return []

  const blockedVillas = new Set(candidates.map((c) => c.villaId))
  const sold = new Set<string>()
  for (const r of reservations) {
    if (r.status !== 'confirmed' || !blockedVillas.has(r.villaId)) continue
    const last = Math.min(end, toDay(r.checkOut) - 1)
    for (let day = Math.max(start, toDay(r.checkIn)); day <= last; day += 1) sold.add(`${r.villaId}:${day}`)
  }
  return candidates.filter((c) => !sold.has(`${c.villaId}:${c.day}`)).map((c) => c.day)
}

/** Headline totals only (used for the comparison period). */
export function computePeriodStats(
  villas: Villa[],
  reservations: Reservation[],
  startIso: string,
  endIso: string,
  /** Blocked nights: not bookable (see unbookableDays). */
  blocked: BlockedNight[] = [],
): PeriodStats {
  const start = toDay(startIso)
  const end = toDay(endIso)
  const stats: PeriodStats = { revenue: 0, roomNights: 0, bookableNights: 0, reservations: 0, leadTimeDaysTotal: 0, cancelled: 0 }

  for (const villa of villas) {
    const [from, to] = villaLiveRange(villa)
    stats.bookableNights += overlapDays(start, end, from, to)
  }
  stats.bookableNights -= unbookableDays(villas, reservations, blocked, start, end).length

  for (const r of reservations) {
    const checkIn = toDay(r.checkIn)
    const lastNight = toDay(r.checkOut) - 1

    if (checkIn >= start && checkIn <= end) {
      if (r.status === 'cancelled') stats.cancelled += 1
      else {
        stats.reservations += 1
        stats.leadTimeDaysTotal += checkIn - toDay(r.bookedAt)
      }
    }
    if (r.status !== 'confirmed' || r.nights <= 0) continue

    const nightsInPeriod = overlapDays(start, end, checkIn, lastNight)
    if (nightsInPeriod === 0) continue
    stats.roomNights += nightsInPeriod
    stats.revenue += (r.revenue / r.nights) * nightsInPeriod
  }
  return stats
}

/** Full breakdown for the selected period: totals, trend buckets, mixes and rankings. */
export function computePeriodBreakdown(
  villas: Villa[],
  reservations: Reservation[],
  startIso: string,
  endIso: string,
  granularity: 'day' | 'month',
  /** Countries shown individually in the mix, in fixed color order (see keyCountries()). */
  keyCountries: string[],
  /** Blocked nights: not bookable (see unbookableDays). */
  blocked: BlockedNight[] = [],
): PeriodBreakdown {
  const start = toDay(startIso)
  const end = toDay(endIso)
  const villasById = new Map(villas.map((v) => [v.id, v]))
  const { buckets, indexOfDay } = buildBuckets(start, end, granularity)

  const totals: PeriodStats = { revenue: 0, roomNights: 0, bookableNights: 0, reservations: 0, leadTimeDaysTotal: 0, cancelled: 0 }
  const revenueByVilla = new Map<string, number>()
  const nightsByVilla = new Map<string, number>()
  const area = new Map<string, { revenue: number; roomNights: number }>()
  const sources = new Map<string, number>()
  const countries = new Map<string, number>()

  // Supply: bookable nights per bucket.
  for (const villa of villas) {
    const [from, to] = villaLiveRange(villa)
    for (const bucket of buckets) {
      const nights = overlapDays(bucket.start, bucket.end, from, to)
      bucket.bookableNights += nights
      totals.bookableNights += nights
    }
  }
  for (const day of unbookableDays(villas, reservations, blocked, start, end)) {
    buckets[indexOfDay[day - start]!]!.bookableNights -= 1
    totals.bookableNights -= 1
  }

  for (const r of reservations) {
    const checkIn = toDay(r.checkIn)
    const lastNight = toDay(r.checkOut) - 1

    // Booking metrics, by check-in date.
    if (checkIn >= start && checkIn <= end) {
      if (r.status === 'cancelled') {
        totals.cancelled += 1
      } else {
        totals.reservations += 1
        totals.leadTimeDaysTotal += checkIn - toDay(r.bookedAt)
        sources.set(r.source, (sources.get(r.source) ?? 0) + 1)
        countries.set(r.guestCountry, (countries.get(r.guestCountry) ?? 0) + 1)
      }
    }

    // Stay metrics, by night stayed.
    if (r.status !== 'confirmed' || r.nights <= 0) continue
    const first = Math.max(start, checkIn)
    const last = Math.min(end, lastNight)
    if (first > last) continue

    const nightlyRevenue = r.revenue / r.nights
    const nights = last - first + 1
    const revenue = nightlyRevenue * nights
    for (let day = first; day <= last; day += 1) {
      const bucket = buckets[indexOfDay[day - start]!]!
      bucket.roomNights += 1
      bucket.revenue += nightlyRevenue
    }
    totals.roomNights += nights
    totals.revenue += revenue
    revenueByVilla.set(r.villaId, (revenueByVilla.get(r.villaId) ?? 0) + revenue)
    nightsByVilla.set(r.villaId, (nightsByVilla.get(r.villaId) ?? 0) + nights)
    const villaArea = villasById.get(r.villaId)?.area ?? 'Unknown'
    const areaRow = area.get(villaArea) ?? { revenue: 0, roomNights: 0 }
    areaRow.revenue += revenue
    areaRow.roomNights += nights
    area.set(villaArea, areaRow)
  }

  // Country mix: the fixed key markets keep their own slice (and color); the rest is "Other".
  const share = (count: number) => (totals.reservations ? (count / totals.reservations) * 100 : 0)
  const countryRows: CountryRow[] = keyCountries
    .map((name, colorIndex) => ({ name, count: countries.get(name) ?? 0, share: share(countries.get(name) ?? 0), colorIndex }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count)
  const keySet = new Set(keyCountries)
  const otherCount = [...countries.entries()].filter(([name]) => !keySet.has(name)).reduce((sum, [, count]) => sum + count, 0)
  if (otherCount > 0) countryRows.push({ name: 'Other', count: otherCount, share: share(otherCount), colorIndex: null })

  // A month bucket cut short by the period boundaries is flagged, so a partial month
  // (e.g. December to date) is not mistaken for a drop in performance.
  const partialNote = (b: Bucket): string | null => {
    if (granularity !== 'month') return null
    const s = dayParts(b.start)
    if (s.date === 1 && dayParts(b.end + 1).date === 1) return null
    const e = dayParts(b.end)
    return `${s.date}–${e.date} ${MONTH_SHORT[e.month - 1]} only`
  }

  return {
    ...totals,
    trend: buckets.map((b) => ({
      key: b.key,
      label: partialNote(b) ? `${b.label}*` : b.label,
      partialNote: partialNote(b),
      revenue: Math.round(b.revenue),
      roomNights: b.roomNights,
      bookableNights: b.bookableNights,
      occupancy: b.bookableNights ? (b.roomNights / b.bookableNights) * 100 : null,
      adr: b.roomNights ? b.revenue / b.roomNights : null,
    })),
    sources: toShareRows(sources, totals.reservations),
    countries: countryRows,
    topVillasByRevenue: topN(revenueByVilla, villasById, 5),
    topVillasByRoomNights: topN(nightsByVilla, villasById, 5),
    revenueByArea: [...area.entries()]
      .map(([name, v]) => ({ area: name, revenue: v.revenue, roomNights: v.roomNights, adr: v.roomNights ? v.revenue / v.roomNights : null }))
      .sort((a, b) => b.revenue - a.revenue),
  }
}

/**
 * Net change in on-the-books (OTB) business per booking date, for stays in [stayStart, stayEnd].
 *
 * OTB on day D = reservations booked on or before D and not cancelled on or before D. So the
 * change from D-1 to D is: nights of bookings made on D, minus nights of bookings cancelled on D.
 * A booking made and cancelled on the same day nets to zero. Only nights inside the stay window
 * count, with revenue spread evenly across a stay's nights.
 *
 * Returns one entry per day from firstDay to lastDay (inclusive), keyed by day number.
 */
export function computeOtbChanges(
  reservations: Reservation[],
  stayStart: number,
  stayEnd: number,
  firstDay: number,
  lastDay: number,
): { roomNights: number; revenue: number }[] {
  const days = Array.from({ length: Math.max(0, lastDay - firstDay + 1) }, () => ({ roomNights: 0, revenue: 0 }))
  const add = (day: number, nights: number, revenue: number) => {
    const slot = days[day - firstDay]
    if (!slot) return
    slot.roomNights += nights
    slot.revenue += revenue
  }

  for (const r of reservations) {
    if (r.nights <= 0) continue
    const nights = overlapDays(stayStart, stayEnd, toDay(r.checkIn), toDay(r.checkOut) - 1)
    if (nights === 0) continue
    const revenue = (r.revenue / r.nights) * nights
    add(toDay(r.bookedAt), nights, revenue)
    if (r.cancelledAt) add(toDay(r.cancelledAt), -nights, -revenue)
  }
  return days
}

/** Derive the KPI values (with comparison) from current and previous period totals. */
export function buildKpis(current: PeriodStats, previous: PeriodStats): KpiValue[] {
  const derive = (s: PeriodStats) => ({
    rsv: s.reservations,
    revenue: s.revenue,
    rns: s.roomNights,
    adr: s.roomNights ? s.revenue / s.roomNights : null,
    occupancy: s.bookableNights ? (s.roomNights / s.bookableNights) * 100 : null,
    leadTime: s.reservations ? s.leadTimeDaysTotal / s.reservations : null,
    revpar: s.bookableNights ? s.revenue / s.bookableNights : null,
    cancellationRate: s.reservations + s.cancelled ? (s.cancelled / (s.reservations + s.cancelled)) * 100 : null,
  })
  const cur = derive(current)
  const prev = derive(previous)

  const pct = (a: number | null, b: number | null) => (a === null || b === null || b === 0 ? null : ((a - b) / Math.abs(b)) * 100)
  const pp = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b)

  const kpi = (key: KpiValue['key'], label: string, unit: 'pct' | 'pp', higherIsBetter: boolean | null): KpiValue => ({
    key,
    label,
    value: cur[key],
    previous: prev[key],
    change: unit === 'pct' ? pct(cur[key], prev[key]) : pp(cur[key], prev[key]),
    changeUnit: unit,
    higherIsBetter,
  })

  return [
    kpi('rsv', 'RSV', 'pct', true),
    kpi('revenue', 'Revenue', 'pct', true),
    kpi('adr', 'ADR', 'pct', true),
    kpi('revpar', 'RevPAR', 'pct', true),
    kpi('rns', 'RNS', 'pct', true),
    kpi('occupancy', 'OCC', 'pp', true),
    kpi('leadTime', 'Lead Time', 'pct', null),
    kpi('cancellationRate', 'Cancellation', 'pp', false),
  ]
}
