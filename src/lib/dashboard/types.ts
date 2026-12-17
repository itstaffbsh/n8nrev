/**
 * Response shapes the dashboard API returns. Values are raw numbers; formatting
 * happens in the UI (see src/lib/format.ts) so the API stays reusable.
 */

export type KpiKey = 'rsv' | 'revenue' | 'adr' | 'rns' | 'occupancy' | 'leadTime' | 'revpar' | 'cancellationRate'

export interface KpiValue {
  key: KpiKey
  label: string
  value: number | null
  previous: number | null
  /** Percentage change for most KPIs, percentage-point change for rates (see `changeUnit`). */
  change: number | null
  changeUnit: 'pct' | 'pp'
  /** Whether "up" is good, bad, or neither for this KPI. */
  higherIsBetter: boolean | null
}

export interface TrendPoint {
  key: string
  label: string
  revenue: number
  roomNights: number
  bookableNights: number
  occupancy: number | null
  adr: number | null
  /** Set when a monthly bucket only covers part of the month (e.g. "1–10 Dec only"). */
  partialNote: string | null
}

export interface ShareRow {
  name: string
  count: number
  share: number
}

export interface CountryRow extends ShareRow {
  /**
   * Fixed color slot for this country (same country = same color under every filter).
   * null for the "Other" group.
   */
  colorIndex: number | null
}

export interface VillaRankRow {
  villaId: string
  name: string
  area: string
  bedrooms: number
  value: number
}

export interface AreaRow {
  area: string
  revenue: number
  roomNights: number
  adr: number | null
}

export interface FilterOptions {
  years: number[]
  /** Last month with actual data, per year (months after this have no actuals yet). */
  lastMonthByYear: Record<string, number>
  bedrooms: number[]
  cities: string[]
  areas: { area: string; city: string }[]
  sources: string[]
  villas: { id: string; name: string; city: string; area: string; bedrooms: number }[]
  minDate: string
  maxDate: string
}

export interface DashboardPeriod {
  start: string
  end: string
  label: string
  /** null when there is no earlier period to compare with ("All years"). */
  comparisonStart: string | null
  comparisonEnd: string | null
  comparisonLabel: string | null
  granularity: 'day' | 'month'
  /** True when the requested period extended past the as-of date and was cut short. */
  truncated: boolean
  /**
   * End of the period as requested, before it was cut at the as-of date (e.g. 31 Dec for
   * "2026" viewed on 10 Dec). null = open-ended ("All years"). Used to pick the stay dates
   * that on-the-books pick-up is counted for.
   */
  requestedEnd: string | null
}

/**
 * Which dataset the numbers come from. 'guesty' = real reservations loaded from Guesty by the
 * n8n workflow, used only when a sync covered every date of the period; 'demo' = the dummy data.
 */
export type DataSourceInfo =
  | { kind: 'demo' }
  | {
      kind: 'guesty'
      /** When the covering sync finished (ISO, UTC). */
      syncedAt: string
      /** Stay dates that sync loaded (inclusive). */
      coverageFrom: string
      coverageTo: string
      /** Reservations the sync could not store, so they are missing from the numbers. */
      rejected: number
      /** True when the comparison period was dropped because no sync covered it. */
      comparisonDropped: boolean
    }

export interface DashboardData {
  dataSource: DataSourceInfo
  asOf: string
  currency: 'IDR'
  period: DashboardPeriod
  kpis: KpiValue[]
  trend: TrendPoint[]
  sources: ShareRow[]
  countries: CountryRow[]
  topVillasByRevenue: VillaRankRow[]
  topVillasByRoomNights: VillaRankRow[]
  revenueByArea: AreaRow[]
  villaCount: number
}

/** Net change in on-the-books business on one booking date (new bookings minus cancellations). */
export interface PickupDay {
  date: string
  label: string
  roomNights: number
  revenue: number
  /** Trailing 7-day average of roomNights. */
  avg7: number
}

export interface PickupSummary {
  asOf: string
  /** Today's on-the-books minus yesterday's. */
  roomNights1d: number
  revenue1d: number
  /** Today's on-the-books minus 7 days ago. */
  roomNights7d: number
  revenue7d: number
}

/** Everything the Performance Details page shows on top of the dashboard data. */
export interface PerformanceDetailsData extends DashboardData {
  /** Trend of the comparison period, same granularity; empty when there is none. */
  comparisonTrend: TrendPoint[]
  /** Villas in the selection that were live at any point in the period × days in the period. */
  totalRooms: number
  /** Bookable nights (room available) in the period and the comparison period. */
  roomAvailable: { value: number; previous: number | null }
  /** Daily pick-up over the last 30 days, for stays inside the requested period. */
  pickupDaily: PickupDay[]
  /** Pick-up for all stays from the start of the as-of month onward. */
  pickupSummary: PickupSummary
}
