'use client'

import { MONTH_LONG } from '@/lib/dates'
import { DateRangePicker } from '@/components/ui/DateRangePicker'
import { Select } from '@/components/ui/Select'
import { useFilters } from './FilterContext'

/** Year + Month selectors shown in the page header (top right, as in the reference design). */
export function PeriodFilters() {
  const { values, options, update, isPending } = useFilters()
  const latestYear = String(options.years[0])
  const selectedYear = values.year ?? (values.from ? '' : latestYear)
  const allYears = selectedYear === 'all'
  const lastMonth = options.lastMonthByYear[allYears ? latestYear : selectedYear || latestYear] ?? 12

  return (
    <div className="flex items-center gap-2">
      {isPending && <span className="text-xs text-ink-muted" role="status">Updating…</span>}
      <Select
        label="Year"
        layout="hidden-label"
        className="w-32"
        placeholder="Year"
        hidePlaceholder
        value={selectedYear}
        options={[{ value: 'all', label: 'All years' }, ...options.years.map((y) => ({ value: String(y), label: String(y) }))]}
        onChange={(year) => update({ year, month: values.month })}
      />
      <Select
        label="Month"
        layout="hidden-label"
        className="w-40"
        placeholder="All months"
        value={values.month ?? ''}
        options={MONTH_LONG.map((m, i) => ({ value: String(i + 1), label: m, disabled: i + 1 > lastMonth }))}
        // Picking a month while "All years" is selected switches to the latest year.
        onChange={(month) => update({ month, year: !values.year || allYears ? latestYear : values.year })}
      />
    </div>
  )
}

/** Dimension filters shown inside the KPI panel. `showVilla={false}` hides the Villa filter (Dashboard). */
export function DimensionFilters({ showVilla = true }: { showVilla?: boolean }) {
  const { values, options, update, reset } = useFilters()

  const areas = options.areas.filter((a) => !values.city || a.city === values.city)
  const villas = options.villas.filter(
    (v) =>
      (!values.city || v.city === values.city) &&
      (!values.area || v.area === values.area) &&
      (!values.bedrooms || String(v.bedrooms) === values.bedrooms),
  )
  const hasFilters = Object.values(values).some(Boolean)

  return (
    <div className="flex flex-col gap-2.5">
      <DateRangePicker
        label="Date"
        value={values.from && values.to ? { from: values.from, to: values.to } : null}
        onChange={(range) => update(range ? { from: range.from, to: range.to } : { from: undefined, to: undefined })}
        minDate={options.minDate}
        maxDate={options.maxDate}
      />
      <Select
        label="Bedrooms"
        value={values.bedrooms ?? ''}
        options={options.bedrooms.map((b) => ({ value: String(b), label: `${b} BR` }))}
        onChange={(bedrooms) => update({ bedrooms })}
      />
      <Select label="City" value={values.city ?? ''} options={options.cities.map((c) => ({ value: c, label: c }))} onChange={(city) => update({ city })} />
      <Select label="Area" value={values.area ?? ''} options={areas.map((a) => ({ value: a.area, label: a.area }))} onChange={(area) => update({ area })} />
      <Select label="Source" value={values.source ?? ''} options={options.sources.map((s) => ({ value: s, label: s }))} onChange={(source) => update({ source })} />
      {showVilla && (
        <Select label="Villa" value={values.villa ?? ''} options={villas.map((v) => ({ value: v.id, label: v.name }))} onChange={(villa) => update({ villa })} />
      )}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={reset}
          disabled={!hasFilters}
          className="text-xs text-accent hover:underline disabled:cursor-default disabled:text-ink-faint disabled:no-underline"
        >
          Reset filters
        </button>
      </div>
    </div>
  )
}
