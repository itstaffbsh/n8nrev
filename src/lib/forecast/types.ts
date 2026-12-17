/** Forecast shapes shared by the server and the UI. */

export const FORECAST_STATUSES = ['draft', 'under_review', 'approved', 'overridden'] as const
export type ForecastStatus = (typeof FORECAST_STATUSES)[number]

export const STATUS_LABELS: Record<ForecastStatus, string> = {
  draft: 'Draft',
  under_review: 'Under Review',
  approved: 'Approved',
  overridden: 'Overridden',
}

/** One full set of forecast numbers for a month. Revenue and OCC are always derived from the others. */
export interface ForecastValues {
  roomNights: number
  adr: number
  reservations: number
  revenue: number
  occupancy: number
  bookableNights: number
}

/** The three numbers a user edits; everything else is derived so the set stays consistent. */
export interface EditableValues {
  roomNights: number
  adr: number
  reservations: number
}

export function deriveValues(input: EditableValues, bookableNights: number): ForecastValues {
  const roomNights = Math.round(input.roomNights)
  const adr = Math.round(input.adr)
  return {
    roomNights,
    adr,
    reservations: Math.round(input.reservations),
    revenue: roomNights * adr,
    occupancy: bookableNights ? (roomNights / bookableNights) * 100 : 0,
    bookableNights,
  }
}

export interface MonthStats {
  roomNights: number
  revenue: number
  occupancy: number | null
  adr: number | null
}

/** Everything the system forecast was built from, stored with the forecast for transparency. */
export interface ForecastInputs {
  methodVersion: string
  asOf: string
  leadDays: number
  bookableNights: number
  otb: MonthStats & { reservations: number }
  lastYear: (MonthStats & { month: string; otbRoomNightsAtLead: number; pickup: number | null; avgStay: number | null }) | null
  recent: (MonthStats & { months: string[]; otbRoomNightsAtLead: number; pickup: number | null; occupancyTrend: number | null; adrTrend: number | null; avgStay: number | null }) | null
  blend: {
    pickup: number
    roomNightsFromPickup: number
    roomNightsFromSeasonal: number | null
    weightPickup: number
    occupancySeasonal: number | null
    adrSeasonal: number | null
    adrOtb: number | null
    weightAdrOtb: number
    avgStay: number
  }
}

export interface ActualValues extends MonthStats {
  reservations: number
  /** False while the month is still in progress (values are "to date"). */
  complete: boolean
  throughDate: string
}

export interface BacktestRow {
  month: string
  forecastRevenue: number
  actualRevenue: number
  revenueErrorPct: number
  forecastRoomNights: number
  actualRoomNights: number
  roomNightsErrorPct: number
}

export type RevisionKind = 'system' | 'adjustment' | 'override'

export interface ForecastRevision {
  id: string
  revisionNo: number
  kind: RevisionKind
  values: ForecastValues
  reason: string | null
  createdBy: string | null
  createdAt: string
}

export type TimelineItem =
  | { type: 'event'; id: string; kind: string; fromStatus: string | null; toStatus: string | null; note: string | null; revisionNo: number | null; actor: string | null; at: string }
  | { type: 'comment'; id: string; body: string; actor: string; at: string }

export interface ForecastActions {
  adjust: boolean
  submit: boolean
  approve: boolean
  /** Why approve is not available even though the role allows it (e.g. you submitted it). */
  approveBlockedReason: string | null
  returnToDraft: boolean
  override: boolean
  comment: boolean
}

export interface ForecastDetail {
  id: string
  targetMonth: string
  monthLabel: string
  status: ForecastStatus
  asOfDate: string
  methodVersion: string
  createdBy: string | null
  createdAt: string
  submittedBy: string | null
  system: ForecastValues
  otb: ForecastInputs['otb']
  inputs: ForecastInputs
  current: ForecastRevision
  approved: ForecastRevision | null
  actual: ActualValues | null
  revisions: ForecastRevision[]
  timeline: TimelineItem[]
  actions: ForecastActions
}

/** One month of the rolling 12-month outlook (goal method, see server/forecast/outlook.ts). */
export interface OutlookMonth {
  /** "YYYY-MM-01" */
  monthStart: string
  label: string
  /** The as-of month itself: nights before today are already final. */
  inProgress: boolean
  roomAvailable: number
  otbRoomNights: number
  otbRevenue: number
  /** On the books at the same date last year, for the same month last year. */
  stlyRoomNights: number
  /** OTB ÷ STLY; null without STLY bookings. */
  pace: number | null
  pickup28: number
  lyPickup28: number
  /** Market demand index; null while no market data source is connected. */
  demandIndex: number | null
  seasonIndex: number | null
  /** The three capped factors applied to last year's remaining pick-up, and the seasonal weight. */
  factors: { pace: number; trend: number; demand: number; seasonWeight: number }
  remainingLy: number
  forecastRoomNights: number
  forecastRevenue: number
  forecastOccupancy: number | null
  forecastAdr: number | null
  forecastRevpar: number | null
  goalLowRoomNights: number
  goalHighRoomNights: number
  goalLowRevenue: number
  goalHighRevenue: number
  lyRoomNights: number | null
  lyRevenue: number | null
  lyRoomAvailable: number | null
}

export interface OutlookTotals {
  forecastRoomNights: number
  forecastRevenue: number
  forecastOccupancy: number | null
  forecastAdr: number | null
  forecastRevpar: number | null
  lyRoomNights: number
  lyRevenue: number
  lyOccupancy: number | null
  lyAdr: number | null
  lyRevpar: number | null
  /** Forecast revenue vs last year's actual for the same months, in %. */
  revenueChange: number | null
  otbRoomNights: number
  /** Share of forecast room nights already on the books, in %. */
  otbShare: number | null
}

export interface ForecastOutlook {
  asOf: string
  months: OutlookMonth[]
  totals: OutlookTotals
  /** This year's occupancy vs the 2-year seasonal average (completed months). */
  level: number
  /** This year's ADR change vs last year (completed months), as a fraction. */
  adrYoY: number
}

/** The official (workflow) forecast for a month, as shown next to the outlook. */
export interface OfficialForecast {
  id: string
  targetMonth: string
  status: ForecastStatus
  /** Latest approved version if there is one, else the current version. */
  values: ForecastValues
  versionLabel: string
}

export interface ForecastSummary {
  id: string
  targetMonth: string
  monthLabel: string
  status: ForecastStatus
  systemRevenue: number
  currentRevenue: number
  approvedRevenue: number | null
  actualRevenue: number | null
  actualComplete: boolean
  revisionCount: number
  commentCount: number
  updatedAt: string
}
