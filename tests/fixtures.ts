import type { Reservation, Villa } from '@/lib/domain/types'

export function villa(id: string, overrides: Partial<Villa> = {}): Villa {
  return { id, name: `Villa ${id}`, bedrooms: 2, city: 'Badung', area: 'Canggu', activeFrom: '2024-01-01', activeTo: null, currency: 'IDR', ...overrides }
}

let seq = 0
export function stay(villaId: string, checkIn: string, checkOut: string, revenue: number, overrides: Partial<Reservation> = {}): Reservation {
  const nights = Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000)
  seq += 1
  return {
    id: `R${seq}`,
    villaId,
    source: 'Airbnb',
    status: 'confirmed',
    bookedAt: checkIn,
    checkIn,
    checkOut,
    nights,
    revenue,
    currency: 'IDR',
    guestCountry: 'Australia',
    cancelledAt: null,
    ...overrides,
  }
}
