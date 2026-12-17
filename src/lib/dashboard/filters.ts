import { z } from 'zod'
import { isIsoDate } from '@/lib/dates'

/**
 * Dashboard filters, shared by the URL, the page, and the API.
 * Every value arriving from the browser is validated here before it reaches business logic.
 */

const optionalText = z
  .string()
  .trim()
  .max(80)
  .regex(/^[\p{L}\p{N} .&'()\-]+$/u, 'Contains unsupported characters')
  .optional()

const isoDate = z.string().refine(isIsoDate, 'Must be a valid date (YYYY-MM-DD)').optional()

export const dashboardFiltersSchema = z
  .object({
    /** A calendar year, or "all" for every year with data (from the start of the data to the as-of date). */
    year: z.union([z.literal('all'), z.coerce.number().int().min(2000).max(2100)]).optional(),
    month: z.coerce.number().int().min(1).max(12).optional(),
    from: isoDate,
    to: isoDate,
    bedrooms: z.coerce.number().int().min(1).max(50).optional(),
    city: optionalText,
    area: optionalText,
    source: optionalText,
    villa: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).optional(),
  })
  .refine((f) => !(f.from && f.to) || f.from <= f.to, { message: '"from" must be on or before "to"', path: ['from'] })
  .refine((f) => Boolean(f.from) === Boolean(f.to), { message: 'Provide both "from" and "to"', path: ['to'] })

export type DashboardFilters = z.infer<typeof dashboardFiltersSchema>

export const FILTER_KEYS = ['year', 'month', 'from', 'to', 'bedrooms', 'city', 'area', 'source', 'villa'] as const
export type FilterKey = (typeof FILTER_KEYS)[number]

/** Read known keys from URL search params, dropping empty values and unknown keys. */
export function pickFilterParams(params: Record<string, string | string[] | undefined>): Record<string, string> {
  const picked: Record<string, string> = {}
  for (const key of FILTER_KEYS) {
    const raw = params[key]
    const value = Array.isArray(raw) ? raw[0] : raw
    if (value !== undefined && value !== '') picked[key] = value
  }
  return picked
}

export function parseDashboardFilters(
  params: Record<string, string | string[] | undefined>,
): { ok: true; filters: DashboardFilters } | { ok: false; errors: string[] } {
  const result = dashboardFiltersSchema.safeParse(pickFilterParams(params))
  if (result.success) return { ok: true, filters: result.data }
  return { ok: false, errors: result.error.issues.map((i) => `${i.path.join('.') || 'filters'}: ${i.message}`) }
}
