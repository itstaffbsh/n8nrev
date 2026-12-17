import { describe, expect, it } from 'vitest'
import { dashboardFiltersSchema } from '@/lib/dashboard/filters'
import { PeriodError, resolvePeriod } from '@/server/dashboard/period'

const AS_OF = '2026-12-10'

describe('resolvePeriod', () => {
  it('compares a whole month with the previous month', () => {
    const p = resolvePeriod({ year: 2026, month: 3 }, AS_OF)
    expect(p).toMatchObject({ start: '2026-03-01', end: '2026-03-31', label: 'March 2026', comparisonStart: '2026-02-01', comparisonEnd: '2026-02-28', granularity: 'day' })
  })

  it('truncates the current year to the as-of date and compares with the same dates last year', () => {
    const p = resolvePeriod({}, AS_OF)
    expect(p).toMatchObject({ start: '2026-01-01', end: '2026-12-10', truncated: true, comparisonStart: '2025-01-01', comparisonEnd: '2025-12-10', granularity: 'month' })
    // The requested end is kept, for on-the-books pick-up of future stays.
    expect(p.requestedEnd).toBe('2026-12-31')
    expect(p.label).toBe('2026 (to date)')
  })

  it('compares a custom range with the same number of days immediately before', () => {
    const p = resolvePeriod({ from: '2026-05-11', to: '2026-05-20' }, AS_OF)
    expect(p.comparisonStart).toBe('2026-05-01')
    expect(p.comparisonEnd).toBe('2026-05-10')
  })

  it('"All years" runs from the start of the data to the as-of date, without a comparison', () => {
    const p = resolvePeriod({ year: 'all', month: 3 }, AS_OF, '2024-01-01')
    expect(p).toMatchObject({
      start: '2024-01-01', end: '2026-12-10', granularity: 'month', truncated: false,
      comparisonStart: null, comparisonEnd: null, comparisonLabel: null, requestedEnd: null,
    })
    expect(p.label).toBe('All years (1 Jan 2024 – 10 Dec 2026)')
    // A date range still wins over "All years".
    expect(resolvePeriod({ year: 'all', from: '2026-05-01', to: '2026-05-31' }, AS_OF, '2024-01-01').start).toBe('2026-05-01')
  })

  it('rejects periods in the future and ranges over 3 years', () => {
    expect(() => resolvePeriod({ year: 2027 }, AS_OF)).toThrow(PeriodError)
    expect(() => resolvePeriod({ from: '2020-01-01', to: '2026-01-01' }, AS_OF)).toThrow(/too long/)
  })
})

describe('dashboardFiltersSchema', () => {
  it('coerces numbers from the URL', () => {
    expect(dashboardFiltersSchema.parse({ year: '2026', month: '3', bedrooms: '2' })).toEqual({ year: 2026, month: 3, bedrooms: 2 })
    expect(dashboardFiltersSchema.parse({ year: 'all' })).toEqual({ year: 'all' })
  })

  it.each([
    [{ month: '13' }],
    [{ year: 'every' }],
    [{ from: '2026-02-30', to: '2026-03-01' }],
    [{ from: '2026-03-02', to: '2026-03-01' }],
    [{ from: '2026-03-01' }],
    [{ area: '<script>alert(1)</script>' }],
    [{ villa: "1' OR '1'='1" }],
  ])('rejects invalid input %j', (input) => {
    expect(dashboardFiltersSchema.safeParse(input).success).toBe(false)
  })
})
