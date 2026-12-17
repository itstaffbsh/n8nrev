/**
 * Calendar-date helpers. All date math is done on integer "day numbers"
 * (days since 1970-01-01, UTC) so there are no time-zone or DST surprises.
 */
import type { IsoDate } from './domain/types'

const MS_PER_DAY = 86_400_000
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
export const MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false
  return toIsoDate(toDay(value)) === value // rejects 2026-02-30 etc.
}

export function toDay(iso: IsoDate): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY)
}

export function toIsoDate(day: number): IsoDate {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10)
}

export function dayParts(day: number): { year: number; month: number; date: number } {
  const d = new Date(day * MS_PER_DAY)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, date: d.getUTCDate() }
}

export function dayOf(year: number, month: number, date: number): number {
  return Math.floor(Date.UTC(year, month - 1, date) / MS_PER_DAY)
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function lastDayOfMonth(year: number, month: number): number {
  return dayOf(year, month, daysInMonth(year, month))
}

/** Shift by whole months, clamping the day-of-month (Mar 31 - 1 month = Feb 28/29). */
export function addMonths(day: number, months: number): number {
  const { year, month, date } = dayParts(day)
  const index = year * 12 + (month - 1) + months
  const y = Math.floor(index / 12)
  const m = (index % 12) + 1
  return dayOf(y, m, Math.min(date, daysInMonth(y, m)))
}

/** Number of nights in [start, end] inclusive that overlap [otherStart, otherEnd] inclusive. */
export function overlapDays(start: number, end: number, otherStart: number, otherEnd: number): number {
  return Math.max(0, Math.min(end, otherEnd) - Math.max(start, otherStart) + 1)
}

export function formatDayShort(day: number): string {
  const { year, month, date } = dayParts(day)
  return `${date} ${MONTH_SHORT[month - 1]} ${year}`
}
