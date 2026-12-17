'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { formatIsoDate } from '@/lib/format'

export interface DateRange {
  from: string
  to: string
}

interface Preset {
  label: string
  range: (maxDate: string) => DateRange
}

interface DateRangePickerProps {
  label: string
  value: DateRange | null
  onChange: (range: DateRange | null) => void
  minDate: string
  maxDate: string
}

const iso = (d: Date) => d.toISOString().slice(0, 10)
const parse = (s: string) => new Date(`${s}T00:00:00Z`)
const addDays = (s: string, days: number) => {
  const d = parse(s)
  d.setUTCDate(d.getUTCDate() + days)
  return iso(d)
}

/** Presets are relative to the latest data date, not the computer clock. */
const PRESETS: Preset[] = [
  { label: 'Last 7 days', range: (max) => ({ from: addDays(max, -6), to: max }) },
  { label: 'Last 30 days', range: (max) => ({ from: addDays(max, -29), to: max }) },
  { label: 'Last 90 days', range: (max) => ({ from: addDays(max, -89), to: max }) },
  { label: 'Month to date', range: (max) => ({ from: `${max.slice(0, 8)}01`, to: max }) },
  {
    label: 'Last month',
    range: (max) => {
      const firstOfThis = parse(`${max.slice(0, 8)}01`)
      const lastOfPrev = new Date(firstOfThis.getTime() - 86_400_000)
      return { from: `${iso(lastOfPrev).slice(0, 8)}01`, to: iso(lastOfPrev) }
    },
  },
  { label: 'Year to date', range: (max) => ({ from: `${max.slice(0, 4)}-01-01`, to: max }) },
]

/** Date range control: preset list plus a custom range using native date inputs (no extra library). */
export function DateRangePicker({ label, value, onChange, minDate, maxDate }: DateRangePickerProps) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<DateRange>(value ?? { from: '', to: '' })
  const rootRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const labelId = useId()

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggle = () => {
    if (!open) setDraft(value ?? { from: '', to: '' })
    setOpen((o) => !o)
  }

  const apply = (range: DateRange | null) => {
    onChange(range)
    setOpen(false)
  }

  const activePreset = value ? PRESETS.find((p) => {
    const r = p.range(maxDate)
    return r.from === value.from && r.to === value.to
  }) : undefined

  const draftValid = Boolean(draft.from && draft.to && draft.from <= draft.to)
  const buttonText = value ? (activePreset?.label ?? `${formatIsoDate(value.from)} – ${formatIsoDate(value.to)}`) : 'Select date range'

  return (
    <div ref={rootRef} className="relative flex items-center gap-3">
      <span id={labelId} className="w-24 shrink-0 text-sm font-bold text-ink">
        {label}
      </span>
      <button
        type="button"
        aria-labelledby={labelId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        className="flex h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-accent-strong/70 bg-surface-2 px-3 text-left text-sm outline-none hover:border-accent focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <span className={`truncate ${value ? 'text-ink' : 'text-ink-muted'}`}>{buttonText}</span>
        <svg aria-hidden className="h-3 w-3 shrink-0 text-ink-muted" viewBox="0 0 12 12">
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Choose date range"
          className="absolute right-0 top-full z-30 mt-2 w-72 rounded-lg border border-line-strong bg-surface-2 p-2 shadow-2xl shadow-black"
        >
          <ul className="mb-2">
            {PRESETS.map((p) => {
              const selected = activePreset?.label === p.label
              return (
                <li key={p.label}>
                  <button
                    type="button"
                    onClick={() => apply(p.range(maxDate))}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm text-ink hover:bg-white/5"
                  >
                    {p.label}
                    {selected && <span aria-label="selected" className="font-bold text-accent">✓</span>}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="border-t border-line pt-2">
            <p className="mb-2 px-2 text-xs text-ink-muted">Custom range</p>
            <div className="grid grid-cols-2 gap-2 px-2">
              <label className="text-xs text-ink-muted">
                From
                <input
                  type="date"
                  min={minDate}
                  max={maxDate}
                  value={draft.from}
                  onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
                  className="mt-1 h-8 w-full rounded-md border border-line-strong bg-surface px-2 text-sm text-ink"
                />
              </label>
              <label className="text-xs text-ink-muted">
                To
                <input
                  type="date"
                  min={draft.from || minDate}
                  max={maxDate}
                  value={draft.to}
                  onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
                  className="mt-1 h-8 w-full rounded-md border border-line-strong bg-surface px-2 text-sm text-ink"
                />
              </label>
            </div>
            <div className="mt-3 flex justify-between px-2 pb-1">
              <button type="button" onClick={() => apply(null)} className="text-sm text-ink-muted hover:text-ink">
                Clear
              </button>
              <button
                type="button"
                disabled={!draftValid}
                onClick={() => apply(draft)}
                className="rounded-md bg-accent-strong px-3 py-1 text-sm font-bold text-black disabled:cursor-not-allowed disabled:opacity-40"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
