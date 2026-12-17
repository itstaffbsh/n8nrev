import 'server-only'
import type { DashboardFilters } from '@/lib/dashboard/filters'
import type { DashboardPeriod } from '@/lib/dashboard/types'
import { MONTH_LONG, MONTH_SHORT, addMonths, dayOf, dayParts, lastDayOfMonth, toDay, toIsoDate } from '@/lib/dates'

export class PeriodError extends Error {}

const MAX_RANGE_DAYS = 366 * 3

/**
 * Turns the Year / Month / Date-range filters into a concrete period and its comparison period.
 *
 * Rules:
 * - A date range (from + to) wins over Year/Month.
 * - Year without month = the whole year; no year = the as-of year.
 * - Year "all" = from the start of the data to the as-of date (month is ignored). There is no
 *   earlier data, so it has no comparison period.
 * - The dashboard shows ACTUALS only, so the period ends at the as-of date at the latest.
 * - Comparison = the previous equivalent period:
 *     whole calendar months -> the same number of months earlier (e.g. Mar 2026 -> Feb 2026,
 *     full year 2026 -> 2025, and year-to-date 2026 -> the same dates in 2025);
 *     any other range -> the same number of days immediately before.
 */
export function resolvePeriod(filters: DashboardFilters, asOf: string, dataStart?: string): DashboardPeriod {
  const asOfDay = toDay(asOf)
  const asOfYear = dayParts(asOfDay).year
  let start: number
  let end: number
  let label: string

  if (!(filters.from && filters.to) && filters.year === 'all') {
    if (!dataStart) throw new PeriodError('All years is not available.')
    start = toDay(dataStart)
    return {
      start: toIsoDate(start),
      end: toIsoDate(asOfDay),
      label: `All years (${formatRange(start, asOfDay)})`,
      comparisonStart: null,
      comparisonEnd: null,
      comparisonLabel: null,
      granularity: 'month',
      truncated: false,
      requestedEnd: null,
    }
  }

  if (filters.from && filters.to) {
    start = toDay(filters.from)
    end = toDay(filters.to)
    label = formatRange(start, end)
  } else {
    const year = typeof filters.year === 'number' ? filters.year : asOfYear
    if (filters.month) {
      start = dayOf(year, filters.month, 1)
      end = lastDayOfMonth(year, filters.month)
      label = `${MONTH_LONG[filters.month - 1]} ${year}`
    } else {
      start = dayOf(year, 1, 1)
      end = dayOf(year, 12, 31)
      label = String(year)
    }
  }

  if (end - start + 1 > MAX_RANGE_DAYS) throw new PeriodError('Date range is too long (maximum 3 years).')
  if (start > asOfDay) {
    throw new PeriodError(`No actual data yet for this period. Data is available up to ${formatRange(asOfDay, asOfDay)}.`)
  }

  // Decide the comparison shift BEFORE truncating to the as-of date.
  const s = dayParts(start)
  const e = dayParts(end)
  const wholeMonths = s.date === 1 && end === lastDayOfMonth(e.year, e.month)
  const monthCount = (e.year - s.year) * 12 + (e.month - s.month) + 1
  const dayCount = end - start + 1
  const shift = (day: number) => (wholeMonths ? addMonths(day, -monthCount) : day - dayCount)

  const requestedEnd = end
  const truncated = end > asOfDay
  if (truncated) {
    end = asOfDay
    label = `${label} (to date)`
  }

  const comparisonStart = shift(start)
  const comparisonEnd = shift(end)

  return {
    start: toIsoDate(start),
    end: toIsoDate(end),
    label,
    comparisonStart: toIsoDate(comparisonStart),
    comparisonEnd: toIsoDate(comparisonEnd),
    comparisonLabel: formatRange(comparisonStart, comparisonEnd),
    granularity: end - start + 1 <= 62 ? 'day' : 'month',
    truncated,
    requestedEnd: toIsoDate(requestedEnd),
  }
}

function formatRange(start: number, end: number): string {
  const a = dayParts(start)
  const b = dayParts(end)
  const endsMonth = end === lastDayOfMonth(b.year, b.month)
  if (a.date === 1 && endsMonth && a.year === b.year) {
    if (a.month === 1 && b.month === 12) return String(a.year)
    if (a.month === b.month) return `${MONTH_LONG[a.month - 1]} ${a.year}`
  }
  const left = `${a.date} ${MONTH_SHORT[a.month - 1]}`
  const right = `${b.date} ${MONTH_SHORT[b.month - 1]} ${b.year}`
  if (start === end) return right
  return a.year === b.year ? `${left} – ${right}` : `${left} ${a.year} – ${right}`
}
