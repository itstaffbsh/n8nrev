import 'server-only'
import type { Reservation } from '@/lib/domain/types'
import { toDay, toIsoDate } from '@/lib/dates'
import { generateDummyDataset } from '@/server/data/dummy/generator'
import type { PriceLabsClient, ReservationQuery } from './types'

/**
 * Mock PriceLabs account built from the dummy dataset, returning responses in the real API
 * format. On top of the existing bookings it contains a few realistic changes since the last
 * import, so a sync visibly does something:
 * - 12 new bookings made today for the coming weeks          -> inserted
 * - 4 upcoming bookings cancelled today                       -> updated
 * - 2 owner blocks                                            -> skipped (not reservations)
 * - 4 broken rows (missing revenue, bad dates, unknown villa, USD) -> rejected and logged
 */

const CHANNEL: Record<string, string> = {
  Airbnb: 'airbnb', 'Booking.com': 'bookingcom', Agoda: 'agoda', Expedia: 'expedia',
  'Trip.com': 'tripcom', Website: 'website', 'Direct - Guest': 'direct', 'Direct - Agent': 'agent',
}
const PMS = 'mockpms'
const PAGE_SIZE = 2000

function toRow(r: Reservation, listingName: string) {
  return {
    listing_id: `PL-${r.villaId}`,
    listing_name: listingName,
    reservation_id: r.id,
    check_in: r.checkIn,
    check_out: r.checkOut,
    booking_status: r.status === 'confirmed' ? 'booked' : 'cancelled',
    booked_date: `${r.bookedAt}T09:30:00`,
    rental_revenue: r.revenue,
    no_of_days: r.nights,
    currency: r.currency,
    cancelled_on: r.cancelledAt ? `${r.cancelledAt}T11:00:00` : null,
    booking_channel: CHANNEL[r.source] ?? 'direct',
    guestName: 'Hidden',
  }
}

export class MockPriceLabsClient implements PriceLabsClient {
  readonly mode = 'mock' as const
  private readonly data

  constructor(private readonly asOf: string) {
    this.data = generateDummyDataset(asOf)
  }

  async getListings(): Promise<unknown[]> {
    return this.data.villas.map((v) => ({
      id: `PL-${v.id}`,
      pms: PMS,
      name: v.name,
      city_name: v.city,
      country: 'Indonesia',
      currency: v.currency,
      no_of_bedrooms: v.bedrooms,
      group: v.city,
      subgroup: v.area,
      isHidden: false,
    }))
  }

  private rows(): Record<string, unknown>[] {
    const today = toDay(this.asOf)
    const names = new Map(this.data.villas.map((v) => [v.id, v.name]))
    const rows: Record<string, unknown>[] = this.data.reservations.map((r) => toRow(r, names.get(r.villaId)!))

    // 4 upcoming bookings cancelled today.
    const upcoming = rows.filter((r) => r.booking_status === 'booked' && toDay(r.check_in as string) > today + 10)
    for (const r of upcoming.filter((_, i) => i % 97 === 0).slice(0, 4)) {
      r.booking_status = 'cancelled'
      r.cancelled_on = `${this.asOf}T08:15:00`
    }

    // 12 new bookings made today, placed on free nights 1-6 weeks ahead.
    const busy = new Map<string, Array<[number, number]>>()
    for (const r of this.data.reservations) {
      if (r.status !== 'confirmed') continue
      const list = busy.get(r.villaId) ?? []
      list.push([toDay(r.checkIn), toDay(r.checkOut)])
      busy.set(r.villaId, list)
    }
    let added = 0
    for (const villa of this.data.villas) {
      if (added >= 12) break
      const stays = busy.get(villa.id) ?? []
      for (let start = today + 7; start < today + 42; start += 1) {
        const end = start + 3
        if (stays.some(([a, b]) => start < b && a < end)) continue
        const nightly = 1_200_000 * villa.bedrooms
        added += 1
        rows.push({
          listing_id: `PL-${villa.id}`, listing_name: villa.name, reservation_id: `PLN-${String(added).padStart(4, '0')}`,
          check_in: toIsoDate(start), check_out: toIsoDate(end), booking_status: 'booked', booked_date: `${this.asOf}T07:45:00`,
          rental_revenue: Math.round((nightly * 3) / 1000) * 1000, no_of_days: 3, currency: 'IDR', cancelled_on: null,
          booking_channel: added % 3 === 0 ? 'bookingcom' : 'airbnb', guestName: 'Hidden',
        })
        break
      }
    }

    // Owner blocks (skipped) and broken rows (rejected).
    const d = (offset: number) => toIsoDate(today + offset)
    const base = { listing_name: 'Villa Amara', booked_date: `${this.asOf}T10:00:00`, currency: 'IDR', cancelled_on: null, booking_channel: 'airbnb', guestName: 'Hidden' }
    rows.push(
      { ...base, listing_id: 'PL-V001', reservation_id: 'PLB-0001', check_in: d(50), check_out: d(53), booking_status: 'blocked', rental_revenue: 0, no_of_days: 3 },
      { ...base, listing_id: 'PL-V002', reservation_id: 'PLB-0002', check_in: d(60), check_out: d(62), booking_status: 'blocked', rental_revenue: 0, no_of_days: 2 },
      { ...base, listing_id: 'PL-V003', reservation_id: 'PLX-0001', check_in: d(20), check_out: d(24), booking_status: 'booked', rental_revenue: 'NA', no_of_days: 4 },
      { ...base, listing_id: 'PL-V004', reservation_id: 'PLX-0002', check_in: d(30), check_out: d(28), booking_status: 'booked', rental_revenue: 9_000_000, no_of_days: 2 },
      { ...base, listing_id: 'PL-UNKNOWN', reservation_id: 'PLX-0003', check_in: d(15), check_out: d(18), booking_status: 'booked', rental_revenue: 7_500_000, no_of_days: 3 },
      { ...base, listing_id: 'PL-V005', reservation_id: 'PLX-0004', check_in: d(25), check_out: d(27), booking_status: 'booked', rental_revenue: 640, no_of_days: 2, currency: 'USD' },
    )
    return rows
  }

  async *getReservations(query: ReservationQuery): AsyncGenerator<unknown[]> {
    const rows = this.rows().filter((r) => (r.check_in as string) >= query.startDate && (r.check_in as string) < query.endDate)
    for (let i = 0; i < rows.length; i += PAGE_SIZE) yield rows.slice(i, i + PAGE_SIZE)
  }
}
