'use client'

import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react'

const INPUT =
  'w-full rounded-lg border bg-surface-2 px-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-60'

interface FieldProps {
  label: string
  error?: string
  hint?: string
}

export function TextField({ label, error, hint, className = '', ...rest }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-xs font-bold text-ink">{label}</label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        className={`${INPUT} h-9 ${error ? 'border-bad' : 'border-line-strong'}`}
        {...rest}
      />
      {(error || hint) && (
        <p id={`${id}-msg`} className={`mt-1 text-xs ${error ? 'text-bad' : 'text-ink-muted'}`}>{error ?? hint}</p>
      )}
    </div>
  )
}

export function TextArea({ label, error, hint, className = '', ...rest }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-xs font-bold text-ink">{label}</label>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        className={`${INPUT} min-h-20 py-2 ${error ? 'border-bad' : 'border-line-strong'}`}
        {...rest}
      />
      {(error || hint) && (
        <p id={`${id}-msg`} className={`mt-1 text-xs ${error ? 'text-bad' : 'text-ink-muted'}`}>{error ?? hint}</p>
      )}
    </div>
  )
}
