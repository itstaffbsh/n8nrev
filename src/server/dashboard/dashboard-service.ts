import 'server-only'
import type { DashboardFilters } from '@/lib/dashboard/filters'
import type { DashboardData, DashboardPeriod, DataSourceInfo, FilterOptions, PerformanceDetailsData, PickupDay } from '@/lib/dashboard/types'
import type { Reservation, Villa } from '@/lib/domain/types'
import { MONTH_SHORT, dayOf, dayParts, toDay, toIsoDate } from '@/lib/dates'
import { getPerformanceRepository, type SyncCoverage } from '@/server/data/repository'
import { DATASET_START } from '@/server/data/dummy/generator'
import { buildKpis, computeOtbChanges, computePeriodBreakdown, computePeriodStats, keyCountries } from './metrics'
import { PeriodError, resolvePeriod } from './period'

/**
 * Dashboard use case: apply access scope + filters -> resolve the period -> calculate metrics.
 * Used by the dashboard page (server-rendered), GET /api/dashboard and the Performance Details page.
 */

/** What the signed-in user may see. areaAccess null = all areas. */
export interface DataScope {
  areaAccess: string[] | null
}

/** Villas the user is allowed to see, before any dashboard filter. */
export function scopeVillas(villas: Villa[], scope: DataScope): Villa[] {
  if (scope.areaAccess === null) return villas
  const allowed = new Set(scope.areaAccess)
  return villas.filter((v) => allowed.has(v.area))
}

function filterVillas(villas: Villa[], f: DashboardFilters): Villa[] {
  return villas.filter(
    (v) =>
      (f.bedrooms === undefined || v.bedrooms === f.bedrooms) &&
      (f.city === undefined || v.city === f.city) &&
      (f.area === undefined || v.area === f.area) &&
      (f.villa === undefined || v.id === f.villa),
  )
}

function filterReservations(reservations: Reservation[], villaIds: Set<string>, f: DashboardFilters, asOf: string): Reservation[] {
  // Ignore anything booked after the as-of date (protects against future-dated imports).
  return reservations.filter(
    (r) => villaIds.has(r.villaId) && (f.source === undefined || r.source === f.source) && r.bookedAt <= asOf,
  )
}

/** The latest Guesty sync whose covered stay dates contain the whole of [start, end]. */
function findCoverage(coverage: SyncCoverage[], start: string, end: string): SyncCoverage | undefined {
  // Newest first (see readGuestyData), so the freshest covering sync wins.
  return coverage.find((c) => c.from <= start && end <= c.to)
}

/**
 * Picks the dataset for a period. Guesty data (loaded by the n8n workflow) is used only when a
 * Guesty sync covered every stay date of the period; otherwise the main (dummy) data is used.
 * The two are never mixed. With Guesty data, the comparison period is dropped unless a sync
 * covered it too, so a period with no synced data is never shown as a fall to zero.
 */
async function pickDataset(period: DashboardPeriod | null) {
  const repo = getPerformanceRepository()
  const [villas, reservations, blockedNights, guesty] = await Promise.all([
    repo.getVillas(),
    repo.getReservations(),
    repo.getBlockedNights(),
    repo.getGuestyData(),
  ])
  const covering = period ? findCoverage(guesty.coverage, period.start, period.end) : undefined
  if (!period || !covering) return { villas, reservations, blockedNights, period, dataSource: { kind: 'demo' } as DataSourceInfo }

  const comparisonCovered =
    period.comparisonStart && period.comparisonEnd ? findCoverage(guesty.coverage, period.comparisonStart, period.comparisonEnd) : undefined
  const dataSource: DataSourceInfo = {
    kind: 'guesty',
    syncedAt: covering.finishedAt,
    coverageFrom: covering.from,
    coverageTo: covering.to,
    rejected: covering.rejected,
    comparisonDropped: Boolean(period.comparisonStart) && !comparisonCovered,
  }
  return {
    villas: guesty.villas,
    reservations: guesty.reservations,
    blockedNights: guesty.blockedNights,
    period: comparisonCovered ? period : { ...period, comparisonStart: null, comparisonEnd: null, comparisonLabel: null },
    dataSource,
  }
}

/** Loads the data, applies access scope + filters and resolves the period. Shared by every dashboard view. */
async function loadView(filters: DashboardFilters, scope: DataScope) {
  const asOf = await getPerformanceRepository().getAsOfDate()
  const dataset = await pickDataset(resolvePeriod(filters, asOf, DATASET_START))
  const period = dataset.period!
  const allReservations = dataset.reservations
  const villas = filterVillas(scopeVillas(dataset.villas, scope), filters)
  const reservations = filterReservations(allReservations, new Set(villas.map((v) => v.id)), filters, asOf)
  return { asOf, period, villas, reservations, allReservations, blocked: dataset.blockedNights, dataSource: dataset.dataSource }
}

type View = Awaited<ReturnType<typeof loadView>>

function buildDashboardData({ asOf, period, villas, reservations, allReservations, blocked, dataSource }: View) {
  const current = computePeriodBreakdown(
    villas,
    reservations,
    period.start,
    period.end,
    period.granularity,
    keyCountries(allReservations),
    blocked,
  )
  // No comparison period ("All years"): empty totals make every change "no comparison".
  const previous =
    period.comparisonStart && period.comparisonEnd
      ? computePeriodStats(villas, reservations, period.comparisonStart, period.comparisonEnd, blocked)
      : null
  const empty = { revenue: 0, roomNights: 0, bookableNights: 0, reservations: 0, leadTimeDaysTotal: 0, cancelled: 0 }

  const data: DashboardData = {
    asOf,
    currency: 'IDR',
    period,
    kpis: buildKpis(current, previous ?? empty),
    trend: current.trend,
    sources: current.sources,
    countries: current.countries,
    topVillasByRevenue: current.topVillasByRevenue,
    topVillasByRoomNights: current.topVillasByRoomNights,
    revenueByArea: current.revenueByArea,
    villaCount: villas.length,
    dataSource,
  }
  return { data, current, previous }
}

export async function getDashboardData(filters: DashboardFilters, scope: DataScope): Promise<DashboardData> {
  return buildDashboardData(await loadView(filters, scope)).data
}

/** Days of pick-up shown in the daily chart. */
const PICKUP_DAYS = 30

/** Dashboard data plus the comparison trend, room available and on-the-books pick-up. */
export async function getPerformanceDetails(filters: DashboardFilters, scope: DataScope): Promise<PerformanceDetailsData> {
  const view = await loadView(filters, scope)
  const { asOf, period, villas, reservations, blocked } = view
  const { data, current, previous } = buildDashboardData(view)

  const comparisonTrend =
    period.comparisonStart && period.comparisonEnd
      ? computePeriodBreakdown(villas, reservations, period.comparisonStart, period.comparisonEnd, period.granularity, [], blocked).trend
      : []

  const asOfDay = toDay(asOf)
  const openEnd = Number.MAX_SAFE_INTEGER

  // Daily pick-up for stays in the requested period (not cut at today: future stays are where
  // pick-up happens). 6 extra days first, so the 7-day average is complete from day one.
  const firstDay = asOfDay - PICKUP_DAYS - 5
  const daily = computeOtbChanges(
    reservations,
    toDay(period.start),
    period.requestedEnd ? toDay(period.requestedEnd) : openEnd,
    firstDay,
    asOfDay,
  )
  const pickupDaily: PickupDay[] = daily.slice(6).map((d, i) => {
    const window = daily.slice(i, i + 7)
    const { date, month } = dayParts(firstDay + 6 + i)
    return {
      date: toIsoDate(firstDay + 6 + i),
      label: `${date} ${MONTH_SHORT[month - 1]}`,
      roomNights: d.roomNights,
      revenue: Math.round(d.revenue),
      avg7: window.reduce((sum, w) => sum + w.roomNights, 0) / window.length,
    }
  })

  // Headline pick-up: every stay from the start of the current month onward.
  const { year, month } = dayParts(asOfDay)
  const last7 = computeOtbChanges(reservations, dayOf(year, month, 1), openEnd, asOfDay - 6, asOfDay)
  const sum = (rows: typeof last7, key: 'roomNights' | 'revenue') => rows.reduce((total, r) => total + r[key], 0)

  const periodStart = toDay(period.start)
  const periodEnd = toDay(period.end)
  const liveVillas = villas.filter((v) => toDay(v.activeFrom) <= periodEnd && (!v.activeTo || toDay(v.activeTo) >= periodStart)).length

  return {
    ...data,
    comparisonTrend,
    totalRooms: liveVillas * (periodEnd - periodStart + 1),
    roomAvailable: { value: current.bookableNights, previous: previous ? previous.bookableNights : null },
    pickupDaily,
    pickupSummary: {
      asOf,
      roomNights1d: last7.at(-1)?.roomNights ?? 0,
      revenue1d: Math.round(last7.at(-1)?.revenue ?? 0),
      roomNights7d: sum(last7, 'roomNights'),
      revenue7d: Math.round(sum(last7, 'revenue')),
    },
  }
}

/**
 * Choices for the filter controls. Pass the current filters so the choices come from the same
 * dataset the period is shown with (Guesty or main, see pickDataset); without them, the main dataset.
 */
export async function getFilterOptions(scope: DataScope, filters?: DashboardFilters): Promise<FilterOptions> {
  const asOf = await getPerformanceRepository().getAsOfDate()
  let period: DashboardPeriod | null = null
  if (filters) {
    try {
      period = resolvePeriod(filters, asOf, DATASET_START)
    } catch (error) {
      if (!(error instanceof PeriodError)) throw error
    }
  }
  const { villas: allVillas, reservations } = await pickDataset(period)
  const villas = scopeVillas(allVillas, scope)
  const asOfParts = dayParts(toDay(asOf))
  const startYear = dayParts(toDay(DATASET_START)).year

  const years: number[] = []
  const lastMonthByYear: Record<string, number> = {}
  for (let y = asOfParts.year; y >= startYear; y -= 1) {
    years.push(y)
    lastMonthByYear[String(y)] = y === asOfParts.year ? asOfParts.month : 12
  }

  const areaMap = new Map<string, string>()
  for (const v of villas) areaMap.set(v.area, v.city)

  return {
    years,
    lastMonthByYear,
    bedrooms: [...new Set(villas.map((v) => v.bedrooms))].sort((a, b) => a - b),
    cities: [...new Set(villas.map((v) => v.city))].sort(),
    areas: [...areaMap.entries()].map(([area, city]) => ({ area, city })).sort((a, b) => a.area.localeCompare(b.area)),
    sources: [...new Set(reservations.map((r) => r.source))].sort(),
    villas: villas
      .map((v) => ({ id: v.id, name: v.name, city: v.city, area: v.area, bedrooms: v.bedrooms }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    minDate: DATASET_START,
    maxDate: asOf,
  }
}
