import 'server-only'
import { isIsoDate, toDay } from '@/lib/dates'
import { listingSchema, reservationSchema, type PriceLabsListing } from './types'

/**
 * Maps PriceLabs records to our own data model and validates them BEFORE anything is saved.
 * Each row ends up as: ok (save it), skip (not a reservation, e.g. owner block) or reject
 * (invalid; logged with the reason so it can be fixed at the source).
 *
 * What PriceLabs does NOT provide (see docs/PRICELABS.md):
 * - guest country: guest data is hidden by PriceLabs -> stored as "Unknown" (keep PMS as source)
 * - villa area: not a PriceLabs field -> taken from the listing's "subgroup" (then "group")
 * - villa go-live date: not provided -> new villas start on the sync date
 */

export interface MappedListing {
  externalId: string
  name: string
  bedrooms: number
  city: string
  area: string
  currency: string
}

export interface MappedReservation {
  externalId: string
  villaId: string
  source: string
  status: 'confirmed' | 'cancelled'
  bookedAt: string
  checkIn: string
  checkOut: string
  nights: number
  revenue: number
  currency: string
  cancelledAt: string | null
}

export type MapResult<T> = { kind: 'ok'; value: T } | { kind: 'skip'; reason: string } | { kind: 'reject'; id: string; reason: string }

const SOURCE_NAMES: Record<string, string> = {
  airbnb: 'Airbnb', bookingcom: 'Booking.com', 'booking.com': 'Booking.com', booking: 'Booking.com', agoda: 'Agoda',
  expedia: 'Expedia', vrbo: 'Vrbo', tripcom: 'Trip.com', 'trip.com': 'Trip.com', website: 'Website',
  direct: 'Direct - Guest', agent: 'Direct - Agent',
}

export function normalizeSource(channel: string | undefined): string {
  if (!channel) return 'Unknown'
  const key = channel.trim().toLowerCase()
  const cleaned = key.replace(/[^\p{L}\p{N} .&'()-]/gu, '').replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()).slice(0, 60)
  return SOURCE_NAMES[key] ?? (cleaned || 'Unknown')
}

/** "2026-12-10T09:30:00" or "2026-12-10" -> "2026-12-10", or null if not a real date. */
function dateOnly(value: string | null | undefined): string | null {
  if (!value) return null
  const d = value.slice(0, 10)
  return isIsoDate(d) ? d : null
}

export function mapListing(raw: unknown): MapResult<MappedListing> {
  const parsed = listingSchema.safeParse(raw)
  if (!parsed.success) return { kind: 'reject', id: String((raw as { id?: unknown })?.id ?? '?'), reason: 'Listing has an unexpected format' }
  const l: PriceLabsListing = parsed.data
  if (l.isHidden) return { kind: 'skip', reason: 'hidden listing' }
  if (l.no_of_bedrooms === null || l.no_of_bedrooms === undefined) return { kind: 'reject', id: l.id, reason: 'Bedroom count missing' }
  return {
    kind: 'ok',
    value: {
      externalId: l.id,
      name: l.name.trim().slice(0, 120),
      bedrooms: Math.max(1, Math.round(l.no_of_bedrooms)), // studios (0) count as 1
      city: l.city_name?.trim() || 'Unknown',
      area: l.subgroup?.trim() || l.group?.trim() || 'Unassigned',
      currency: (l.currency ?? 'IDR').toUpperCase(),
    },
  }
}

export function mapReservation(raw: unknown, villaIdByListing: Map<string, string>, baseCurrency: string): MapResult<MappedReservation> {
  const parsed = reservationSchema.safeParse(raw)
  const id = String((raw as { reservation_id?: unknown })?.reservation_id ?? '?')
  if (!parsed.success) return { kind: 'reject', id, reason: `Unexpected format (${parsed.error.issues[0]?.path.join('.')})` }
  const r = parsed.data

  if (r.booking_status === 'blocked' || r.booking_status === 'available') return { kind: 'skip', reason: r.booking_status }

  const villaId = villaIdByListing.get(r.listing_id)
  if (!villaId) return { kind: 'reject', id, reason: `Unknown listing ${r.listing_id}` }

  const checkIn = dateOnly(r.check_in)
  const checkOut = dateOnly(r.check_out)
  const bookedAt = dateOnly(r.booked_date)
  if (!checkIn || !checkOut) return { kind: 'reject', id, reason: 'Invalid check-in or check-out date' }
  const nights = toDay(checkOut) - toDay(checkIn)
  if (nights <= 0) return { kind: 'reject', id, reason: 'Check-out is not after check-in' }
  if (r.no_of_days !== nights) return { kind: 'reject', id, reason: `no_of_days (${r.no_of_days}) does not match the dates (${nights})` }
  if (!bookedAt) return { kind: 'reject', id, reason: 'Booking date missing (needed for lead time and pace)' }
  if (bookedAt > checkIn) return { kind: 'reject', id, reason: 'Booked after check-in' }
  if (r.rental_revenue === 'NA') return { kind: 'reject', id, reason: 'Revenue not provided by the PMS ("NA")' }
  if (r.rental_revenue < 0) return { kind: 'reject', id, reason: 'Negative revenue' }
  const currency = (r.currency ?? baseCurrency).toUpperCase()
  if (currency !== baseCurrency) return { kind: 'reject', id, reason: `Currency ${currency} not supported yet (expected ${baseCurrency})` }

  const cancelled = r.booking_status === 'cancelled'
  const cancelledAt = cancelled ? (dateOnly(r.cancelled_on) ?? bookedAt) : null

  return {
    kind: 'ok',
    value: {
      externalId: r.reservation_id,
      villaId,
      source: normalizeSource(r.booking_channel),
      status: cancelled ? 'cancelled' : 'confirmed',
      bookedAt,
      checkIn,
      checkOut,
      nights,
      revenue: Math.round(r.rental_revenue * 100) / 100,
      currency,
      cancelledAt,
    },
  }
}
