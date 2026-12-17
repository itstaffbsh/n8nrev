import { describe, expect, it } from 'vitest'
import { mapListing, mapReservation, normalizeSource } from '@/server/integrations/pricelabs/mapper'

const villas = new Map([['PL-1', 'V1']])
const row = (overrides: Record<string, unknown> = {}) => ({
  listing_id: 'PL-1',
  reservation_id: 'RES-1',
  check_in: '2027-01-05',
  check_out: '2027-01-08',
  booking_status: 'booked',
  booked_date: '2026-12-01T10:00:00',
  rental_revenue: 4_500_000,
  no_of_days: 3,
  currency: 'IDR',
  booking_channel: 'bookingcom',
  ...overrides,
})

describe('mapReservation', () => {
  it('maps a valid booking', () => {
    expect(mapReservation(row(), villas, 'IDR')).toEqual({
      kind: 'ok',
      value: {
        externalId: 'RES-1', villaId: 'V1', source: 'Booking.com', status: 'confirmed', bookedAt: '2026-12-01',
        checkIn: '2027-01-05', checkOut: '2027-01-08', nights: 3, revenue: 4_500_000, currency: 'IDR', cancelledAt: null,
      },
    })
  })

  it('maps a cancellation, falling back to the booking date when no cancel date is sent', () => {
    const r = mapReservation(row({ booking_status: 'cancelled' }), villas, 'IDR')
    expect(r.kind === 'ok' && r.value).toMatchObject({ status: 'cancelled', cancelledAt: '2026-12-01' })
  })

  it('skips owner blocks', () => {
    expect(mapReservation(row({ booking_status: 'blocked' }), villas, 'IDR').kind).toBe('skip')
  })

  it.each([
    [{ rental_revenue: 'NA' }, /NA/],
    [{ check_out: '2027-01-05' }, /not after/],
    [{ no_of_days: 4 }, /does not match/],
    [{ listing_id: 'PL-X' }, /Unknown listing/],
    [{ currency: 'USD' }, /USD/],
    [{ booked_date: '2027-02-01' }, /after check-in/],
    [{ booked_date: null }, /Booking date missing/],
    [{ rental_revenue: -1 }, /Negative/],
    [{ check_in: 'yesterday' }, /Invalid/],
    [{ booking_status: 'weird' }, /Unexpected format/],
  ])('rejects %j', (overrides, reason) => {
    const r = mapReservation(row(overrides), villas, 'IDR')
    expect(r.kind).toBe('reject')
    expect(r.kind === 'reject' && r.reason).toMatch(reason)
  })
})

describe('mapListing', () => {
  it('takes the area from subgroup and counts studios as 1 bedroom', () => {
    const r = mapListing({ id: 'PL-9', pms: 'guesty', name: ' Studio ', no_of_bedrooms: 0, subgroup: 'Ubud', group: 'Bali' })
    expect(r).toEqual({ kind: 'ok', value: { externalId: 'PL-9', name: 'Studio', bedrooms: 1, city: 'Unknown', area: 'Ubud', currency: 'IDR' } })
  })

  it('skips hidden listings and rejects malformed ones', () => {
    expect(mapListing({ id: 'PL-9', pms: 'x', name: 'n', no_of_bedrooms: 2, isHidden: true }).kind).toBe('skip')
    expect(mapListing({ id: 7 }).kind).toBe('reject')
  })
})

describe('normalizeSource', () => {
  it('normalizes known channels and sanitizes unknown ones', () => {
    expect(normalizeSource('AIRBNB')).toBe('Airbnb')
    expect(normalizeSource(undefined)).toBe('Unknown')
    expect(normalizeSource('<b>bali agent</b>')).toBe('Bbali Agentb')
  })
})
