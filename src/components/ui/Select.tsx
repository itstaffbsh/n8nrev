'use client'

import { useId } from 'react'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

interface SelectProps {
  label: string
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  /** Text for the empty "no filter" option. */
  placeholder?: string
  /** Keep the empty option out of the list (it still shows when the value is empty). */
  hidePlaceholder?: boolean
  /** Show the label to the left (filter panel) instead of hidden (compact toolbar). */
  layout?: 'inline' | 'hidden-label'
  className?: string
}

/** Lightweight dropdown built on the native <select>: accessible and keyboard friendly by default. */
export function Select({ label, value, options, onChange, placeholder = 'All', hidePlaceholder = false, layout = 'inline', className = '' }: SelectProps) {
  const id = useId()
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <label htmlFor={id} className={layout === 'hidden-label' ? 'sr-only' : 'w-24 shrink-0 text-sm font-bold text-ink'}>
        {label}
      </label>
      <div className="relative min-w-0 flex-1">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-full cursor-pointer appearance-none rounded-lg border border-accent-strong/70 bg-surface-2 pl-3 pr-8 text-sm text-ink outline-none transition-colors hover:border-accent focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <option value="" hidden={hidePlaceholder} disabled={hidePlaceholder}>
            {placeholder}
          </option>
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
        <svg aria-hidden className="pointer-events-none absolute right-3 top-1/2 h-3 w-3 -translate-y-1/2 text-ink-muted" viewBox="0 0 12 12">
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </div>
    </div>
  )
}
