'use client'

import { createContext, useContext, useOptimistic, useTransition, type ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { FILTER_KEYS, type FilterKey } from '@/lib/dashboard/filters'
import type { FilterOptions } from '@/lib/dashboard/types'

export type FilterValues = Partial<Record<FilterKey, string>>

interface FilterContextValue {
  values: FilterValues
  options: FilterOptions
  isPending: boolean
  update: (patch: FilterValues) => void
  reset: () => void
}

const FilterContext = createContext<FilterContextValue | null>(null)

/**
 * Keeps dashboard filters in the URL (shareable, back-button friendly). Changing a filter
 * updates the URL; the server re-renders the dashboard with freshly calculated data.
 * useOptimistic makes the controls reflect the new value immediately while data loads.
 */
export function FilterProvider({ values, options, children }: { values: FilterValues; options: FilterOptions; children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [isPending, startTransition] = useTransition()
  const [optimistic, setOptimistic] = useOptimistic(values)

  const navigate = (next: FilterValues) => {
    const params = new URLSearchParams()
    for (const key of FILTER_KEYS) {
      const v = next[key]
      if (v) params.set(key, v)
    }
    const query = params.toString()
    startTransition(() => {
      setOptimistic(next)
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    })
  }

  const update = (patch: FilterValues) => navigate(normalize({ ...optimistic, ...patch }, patch, options))

  return (
    <FilterContext.Provider value={{ values: optimistic, options, isPending, update, reset: () => navigate({}) }}>
      {children}
    </FilterContext.Provider>
  )
}

/** Keeps filter combinations consistent (e.g. an Area that isn't in the chosen City is cleared). */
function normalize(next: FilterValues, patch: FilterValues, options: FilterOptions): FilterValues {
  const result = { ...next }

  // Year/Month and a custom date range are alternatives: picking one clears the other.
  if ('year' in patch || 'month' in patch) {
    delete result.from
    delete result.to
  }
  if (patch.from) {
    delete result.year
    delete result.month
  }
  // "All years" covers every month, so a month filter does not apply.
  if (result.year === 'all') delete result.month
  // A month with no actuals yet in the chosen year is cleared.
  if (result.month && result.year) {
    const last = options.lastMonthByYear[result.year] ?? 12
    if (Number(result.month) > last) delete result.month
  }
  if (result.area && result.city) {
    const area = options.areas.find((a) => a.area === result.area)
    if (area && area.city !== result.city) delete result.area
  }
  if (result.villa) {
    const villa = options.villas.find((v) => v.id === result.villa)
    if (
      villa &&
      ((result.city && villa.city !== result.city) ||
        (result.area && villa.area !== result.area) ||
        (result.bedrooms && String(villa.bedrooms) !== result.bedrooms))
    ) {
      delete result.villa
    }
  }
  for (const key of FILTER_KEYS) if (!result[key]) delete result[key]
  return result
}

export function useFilters(): FilterContextValue {
  const ctx = useContext(FilterContext)
  if (!ctx) throw new Error('useFilters must be used inside <FilterProvider>')
  return ctx
}

/** Dims the dashboard while new numbers are being calculated. */
export function PendingArea({ children, className = '' }: { children: ReactNode; className?: string }) {
  const { isPending } = useFilters()
  return (
    <div aria-busy={isPending} className={`transition-opacity duration-150 ${isPending ? 'opacity-50' : 'opacity-100'} ${className}`}>
      {children}
    </div>
  )
}
