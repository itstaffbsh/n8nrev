import 'server-only'
import { z } from 'zod'

/**
 * PriceLabs Customer API response shapes (https://developers.pricelabs.co, customer API):
 * - GET /v1/listings          -> { listings: PriceLabsListing[] }
 * - GET /v1/reservation_data  -> { pms_name, next_page, data: PriceLabsReservation[] }
 * Field names are PriceLabs' own. They are validated here and mapped to our own types in
 * mapper.ts, so nothing outside this folder depends on the PriceLabs format.
 */

export const listingSchema = z.object({
  id: z.string(),
  pms: z.string(),
  name: z.string(),
  city_name: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  currency: z.string().nullable().optional(),
  no_of_bedrooms: z.number().nullable().optional(),
  group: z.string().nullable().optional(),
  subgroup: z.string().nullable().optional(),
  tags: z.unknown().optional(),
  isHidden: z.boolean().optional(),
})
export type PriceLabsListing = z.infer<typeof listingSchema>

export const listingsResponseSchema = z.object({ listings: z.array(z.unknown()).optional().default([]) })

/** Rows are validated one by one (in mapper.ts) so one bad row doesn't fail the whole page. */
export const reservationsPageSchema = z.object({
  pms_name: z.string(),
  next_page: z.boolean(),
  data: z.array(z.unknown()),
})

export const reservationSchema = z.object({
  listing_id: z.string(),
  listing_name: z.string().optional(),
  reservation_id: z.string().min(1).max(100),
  check_in: z.string(),
  check_out: z.string(),
  booking_status: z.enum(['booked', 'cancelled', 'blocked', 'available']),
  booked_date: z.string().nullable(),
  rental_revenue: z.union([z.number(), z.literal('NA')]),
  no_of_days: z.number().int(),
  currency: z.string().nullable(),
  cancelled_on: z.string().nullable().optional(),
  booking_channel: z.string().optional(),
})
export type PriceLabsReservation = z.infer<typeof reservationSchema>

export interface ReservationQuery {
  pms: string
  /** Check-in window: start inclusive, end exclusive (PriceLabs semantics). */
  startDate: string
  endDate: string
}

/** Implemented by the real HTTP client and by the mock used with dummy data. */
export interface PriceLabsClient {
  readonly mode: 'mock' | 'live'
  getListings(): Promise<unknown[]>
  /** Yields raw reservation rows page by page (pagination handled inside). */
  getReservations(query: ReservationQuery): AsyncGenerator<unknown[]>
}
