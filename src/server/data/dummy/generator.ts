import 'server-only'
import type { Reservation, Villa } from '@/lib/domain/types'
import { addMonths, dayParts, toDay, toIsoDate } from '@/lib/dates'
import { SeededRandom } from '@/lib/random'

/**
 * Deterministic dummy dataset: a villa portfolio in Bali with reservation-level data.
 *
 * Only RAW facts are generated here (villas, reservations). Every KPI shown in the
 * dashboard (ADR, OCC, RevPAR, lead time ...) is calculated from these records by
 * the metrics layer, exactly as it will be once real data arrives.
 *
 * Modelling choices (so the data behaves realistically):
 * - Seasonality: Bali peaks in Jul–Aug and the Christmas/New Year period, dips in Feb and Nov.
 * - Demand grows year over year; nightly rates rise ~6%/year.
 * - Reservations are only "known" if they were booked on or before the as-of date,
 *   so future months contain only on-the-books (OTB) business.
 * - ~8% of bookings are cancelled; they never occupy the calendar.
 */

export interface DummyDataset {
  asOf: string
  villas: Villa[]
  reservations: Reservation[]
}

interface AreaProfile {
  area: string
  city: string
  rate: number
  demand: number
}

const AREAS: AreaProfile[] = [
  { area: 'Seminyak', city: 'Badung', rate: 1.15, demand: 1.05 },
  { area: 'Canggu', city: 'Badung', rate: 1.1, demand: 1.08 },
  { area: 'Pererenan', city: 'Badung', rate: 1.05, demand: 1.0 },
  { area: 'Kerobokan', city: 'Badung', rate: 0.92, demand: 0.95 },
  { area: 'Uluwatu', city: 'Badung', rate: 1.22, demand: 0.98 },
  { area: 'Jimbaran', city: 'Badung', rate: 1.05, demand: 0.92 },
  { area: 'Ubud', city: 'Gianyar', rate: 0.9, demand: 1.02 },
  { area: 'Tegallalang', city: 'Gianyar', rate: 0.82, demand: 0.88 },
  { area: 'Sanur', city: 'Denpasar', rate: 0.95, demand: 0.9 },
  { area: 'Kedungu', city: 'Tabanan', rate: 0.85, demand: 0.85 },
]

const AREA_WEIGHTS: ReadonlyArray<readonly [AreaProfile, number]> = AREAS.map(
  (a) => [a, a.area === 'Seminyak' || a.area === 'Canggu' || a.area === 'Ubud' ? 3 : a.area === 'Kedungu' || a.area === 'Tegallalang' ? 1 : 2] as const,
)

const BEDROOM_WEIGHTS = [[1, 10], [2, 18], [3, 20], [4, 14], [5, 8], [6, 5], [8, 2], [10, 1], [12, 1]] as const

/** Base nightly rate (IDR) by bedroom count, before area/season/quality factors. */
const BASE_RATE: Record<number, number> = {
  1: 1_600_000, 2: 2_600_000, 3: 3_900_000, 4: 5_400_000, 5: 7_000_000,
  6: 8_800_000, 8: 12_500_000, 10: 16_000_000, 12: 20_000_000,
}

/** Demand multiplier by month (index 0 = January). */
const SEASON = [0.88, 0.72, 0.78, 0.86, 0.92, 1.05, 1.22, 1.25, 1.05, 0.95, 0.8, 1.12]
const YEAR_DEMAND: Record<number, number> = { 2024: 0.94, 2025: 1.0, 2026: 1.05, 2027: 1.07 }
const YEAR_RATE: Record<number, number> = { 2024: 1.0, 2025: 1.06, 2026: 1.12, 2027: 1.17 }

const SOURCES = [
  ['Airbnb', 60], ['Booking.com', 24], ['Direct - Guest', 5.5], ['Agoda', 3],
  ['Trip.com', 2.2], ['Website', 2], ['Expedia', 1.8], ['Direct - Agent', 1.5],
] as const

const COUNTRIES = [
  ['Australia', 22], ['Indonesia', 15], ['United States', 9], ['United Kingdom', 8],
  ['Singapore', 6], ['China', 6], ['India', 6], ['Germany', 5], ['Russia', 4],
  ['France', 4], ['Netherlands', 3], ['Japan', 3], ['South Korea', 3], ['Canada', 2],
  ['Malaysia', 2], ['Others', 2],
] as const

const VILLA_NAMES = [
  'Amara', 'Bayu', 'Candra', 'Dewi Sri', 'Esha', 'Gita', 'Hasta', 'Indah', 'Jaya', 'Kirana',
  'Laksmi', 'Mahesa', 'Nirwana', 'Padma', 'Rama', 'Sari', 'Tirta', 'Udaya', 'Wangi', 'Yasa',
  'Asmara', 'Bintang', 'Cahaya', 'Damai', 'Embun', 'Fajar', 'Gading', 'Harum', 'Intan', 'Jingga',
  'Kencana', 'Lestari', 'Melati', 'Nusa', 'Ombak', 'Pelangi', 'Rembulan', 'Samudra', 'Taman', 'Teratai',
  'Arjuna', 'Bulan', 'Cempaka', 'Dharma', 'Eka', 'Gandaria', 'Hening', 'Jepun', 'Kamboja', 'Lontar',
  'Mandala', 'Nawa', 'Paras', 'Puri', 'Ratna', 'Segara', 'Surya', 'Tanjung', 'Uma', 'Wira',
  'Aditya', 'Banyu', 'Citra', 'Dalem', 'Galuh', 'Kawi', 'Lingga', 'Mertha', 'Pandan', 'Sekar',
  'Tunjung', 'Yoga',
]

const SEED = 20241201
const HISTORY_START = '2024-01-01'
/** How far past the as-of date we simulate future (OTB) bookings. */
const FUTURE_DAYS = 365

function buildVillas(rng: SeededRandom, asOfDay: number) {
  const historyStart = toDay(HISTORY_START)
  return VILLA_NAMES.map((name, index) => {
    const profile = rng.weighted(AREA_WEIGHTS)
    const bedrooms = rng.weighted(BEDROOM_WEIGHTS)
    // 70% of villas were live from the start; the rest onboarded later (on the 1st of a month).
    const onboardMonths = rng.next() < 0.7 ? 0 : rng.int(1, 30)
    const activeFromDay = Math.min(addMonths(historyStart, onboardMonths), asOfDay)
    const villa: Villa = {
      id: `V${String(index + 1).padStart(3, '0')}`,
      name: `Villa ${name}`,
      bedrooms,
      city: profile.city,
      area: profile.area,
      activeFrom: toIsoDate(activeFromDay),
      activeTo: null,
      currency: 'IDR',
    }
    const traits = {
      profile,
      quality: rng.between(0.85, 1.2),
      // Larger villas sell fewer nights; each villa has its own popularity.
      baseOccupancy: 0.66 * profile.demand * Math.max(0.75, 1 - 0.025 * (bedrooms - 3)) * rng.between(0.85, 1.12),
    }
    return { villa, traits }
  })
}

function sampleLeadTime(rng: SeededRandom, bedrooms: number, season: number): number {
  const base = rng.next() < 0.25 ? rng.exponential(7) : rng.exponential(55 + bedrooms * 3 + (season > 1.1 ? 20 : 0))
  return Math.min(330, Math.round(base))
}

function sampleStayLength(rng: SeededRandom, meanNights: number): number {
  if (rng.next() < 0.1) return 1
  return Math.min(21, 2 + Math.floor(rng.exponential(meanNights - 2)))
}

export function generateDummyDataset(asOf: string): DummyDataset {
  const rng = new SeededRandom(SEED)
  const asOfDay = toDay(asOf)
  const horizonEnd = asOfDay + FUTURE_DAYS
  const villas = buildVillas(rng, asOfDay)
  const reservations: Reservation[] = []
  let seq = 0

  for (const { villa, traits } of villas) {
    const meanNights = 3.4 + villa.bedrooms * 0.15
    let day = toDay(villa.activeFrom)

    while (day <= horizonEnd) {
      const { year, month, date } = dayParts(day)
      const season = SEASON[month - 1]!
      const occupancyTarget = Math.min(0.95, traits.baseOccupancy * season * (YEAR_DEMAND[year] ?? 1.07))
      // Probability that a stay starts on a free night, chosen so the long-run
      // share of occupied nights approximates the occupancy target.
      const startProbability = occupancyTarget / (meanNights * (1 - occupancyTarget) + occupancyTarget)

      if (rng.next() >= startProbability) {
        day += 1
        continue
      }

      const nights = sampleStayLength(rng, meanNights)
      const leadTime = sampleLeadTime(rng, villa.bedrooms, season)
      const bookedDay = day - leadTime

      // Not booked yet as of today: the night stays open (future bookings are unknown).
      if (bookedDay > asOfDay) {
        day += nights
        continue
      }

      const festive = (month === 12 && date >= 20) || (month === 1 && date <= 5)
      const nightlyRate =
        (BASE_RATE[villa.bedrooms] ?? 5_000_000) *
        traits.profile.rate *
        traits.quality *
        (1 + (season - 1) * 0.7) *
        (YEAR_RATE[year] ?? 1.17) *
        (festive ? 1.3 : 1) *
        (leadTime < 7 ? 0.93 : 1) *
        (nights >= 7 ? 0.92 : 1) *
        rng.between(0.92, 1.08)

      // Cancellations: only "known" if the cancellation happened on or before today.
      let status: Reservation['status'] = 'confirmed'
      let cancelledAt: string | null = null
      if (rng.next() < 0.08) {
        const cancelDay = bookedDay + Math.floor(rng.next() * Math.max(1, day - bookedDay))
        if (cancelDay <= asOfDay) {
          status = 'cancelled'
          cancelledAt = toIsoDate(cancelDay)
        }
      }

      seq += 1
      reservations.push({
        id: `R${String(seq).padStart(6, '0')}`,
        villaId: villa.id,
        source: rng.weighted(SOURCES),
        status,
        bookedAt: toIsoDate(bookedDay),
        checkIn: toIsoDate(day),
        checkOut: toIsoDate(day + nights),
        nights,
        revenue: Math.round((nightlyRate * nights) / 1000) * 1000,
        currency: 'IDR',
        guestCountry: rng.weighted(COUNTRIES),
        cancelledAt,
      })

      // A cancelled booking frees the calendar again; a confirmed one occupies it.
      if (status === 'confirmed') day += nights
    }
  }

  return { asOf, villas: villas.map((v) => v.villa), reservations }
}

/** First day of the dataset, exposed for filter bounds. */
export const DATASET_START = HISTORY_START
