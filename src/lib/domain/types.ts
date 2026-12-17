/**
 * Core domain entities. These are the app's own shapes: data sources (dummy data,
 * PostgreSQL, PriceLabs) are mapped INTO these types, so UI and business logic never
 * depend on an external API's response format.
 *
 * Dates are ISO calendar dates ("YYYY-MM-DD") in property-local time. No time zones.
 */

export type IsoDate = string

export type Currency = 'IDR'

export interface Villa {
  id: string
  name: string
  bedrooms: number
  city: string
  area: string
  /** First night the villa can be sold. Nights before this are not bookable. */
  activeFrom: IsoDate
  /** Last sellable night, or null if still active. */
  activeTo: IsoDate | null
  currency: Currency
}

/**
 * A night the villa's calendar was blocked (manual block, owner stay, …) and so could not be
 * sold. Blocked nights are not bookable: they leave the occupancy denominator (Guesty's rule).
 */
export interface BlockedNight {
  villaId: string
  night: IsoDate
}

export type ReservationStatus = 'confirmed' | 'cancelled'

export interface Reservation {
  id: string
  villaId: string
  source: string
  status: ReservationStatus
  /** Date the booking was created. */
  bookedAt: IsoDate
  /** First night of the stay. */
  checkIn: IsoDate
  /** Departure date (the night before is the last night stayed). */
  checkOut: IsoDate
  nights: number
  /** Total accommodation revenue for the stay, in `currency`, excluding taxes/fees. */
  revenue: number
  currency: Currency
  guestCountry: string
  cancelledAt: IsoDate | null
}
