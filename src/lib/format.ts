/** Number formatting used across the UI. One place, so every screen formats the same way. */

const grouped = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

const UNITS: ReadonlyArray<readonly [number, string]> = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
]

/** 1_534_000_000_000 -> "1.53T", 4_912_000 -> "4.91M", 950 -> "950". */
export function formatCompact(value: number | null, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return '–'
  const abs = Math.abs(value)
  for (const [size, suffix] of UNITS) {
    if (abs >= size) {
      const scaled = value / size
      // Fewer decimals for bigger leading numbers: 1.53T, 15.3B, 153M.
      const decimals = Math.max(0, digits - (Math.floor(Math.log10(Math.abs(scaled))) || 0))
      const text = scaled.toFixed(decimals)
      // Trim trailing zeros only after a decimal point (keep "150M", turn "1.50T" into "1.5T").
      return `${text.includes('.') ? text.replace(/\.?0+$/, '') : text}${suffix}`
    }
  }
  return grouped.format(value)
}

export function formatCurrencyCompact(value: number | null): string {
  return value === null ? '–' : `Rp ${formatCompact(value)}`
}

export function formatNumber(value: number | null, decimals = 0): string {
  if (value === null || !Number.isFinite(value)) return '–'
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value)
}

export function formatPercent(value: number | null, decimals = 1): string {
  return value === null ? '–' : `${formatNumber(value, decimals)}%`
}

export function formatDays(value: number | null): string {
  return value === null ? '–' : `${formatNumber(value, 1)} days`
}

/** Timestamps are shown in Bali time (WITA), the same on the server and in the browser. */
const DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Makassar',
})
export function formatDateTime(iso: string | null): string {
  return iso ? DATE_TIME.format(new Date(iso)) : '–'
}

export function formatSignedPercent(value: number | null, decimals = 1): string {
  if (value === null || !Number.isFinite(value)) return '–'
  return `${value > 0 ? '+' : ''}${formatNumber(value, decimals)}%`
}

export function formatIsoDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}
