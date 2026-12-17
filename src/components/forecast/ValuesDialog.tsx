'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { TextArea, TextField } from '@/components/ui/FormField'
import { Modal } from '@/components/ui/Modal'
import { apiFetch, ApiClientError } from '@/lib/api-client'
import { editValuesSchema, REASON_MIN } from '@/lib/forecast/schemas'
import { deriveValues, type ForecastValues } from '@/lib/forecast/types'
import { formatCurrencyCompact, formatNumber, formatPercent, formatSignedPercent } from '@/lib/format'

interface ValuesDialogProps {
  open: boolean
  mode: 'adjust' | 'override'
  forecastId: string
  currentRevisionId: string
  current: ForecastValues
  system: ForecastValues
  onClose: () => void
  onSaved: () => void
}

const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : null)

/**
 * Edit room nights, ADR and reservations. Revenue and occupancy are calculated from them, so the
 * numbers always stay consistent. A reason is required and saved with the new revision.
 */
export function ValuesDialog({ open, mode, forecastId, currentRevisionId, current, system, onClose, onSaved }: ValuesDialogProps) {
  const [roomNights, setRoomNights] = useState(String(current.roomNights))
  const [adr, setAdr] = useState(String(Math.round(current.adr)))
  const [reservations, setReservations] = useState(String(current.reservations))
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const parsed = { roomNights: Number(roomNights), adr: Number(adr), reservations: Number(reservations) }
  const valid = Object.values(parsed).every((n) => Number.isFinite(n) && n >= 0)
  const preview = valid ? deriveValues(parsed, current.bookableNights) : null

  const save = async () => {
    setFormError(null)
    const check = editValuesSchema.safeParse({ ...parsed, reason, expectedRevisionId: currentRevisionId })
    const next: Record<string, string> = {}
    if (!check.success) for (const i of check.error.issues) next[String(i.path[0])] ??= i.message
    if (parsed.roomNights > current.bookableNights) next.roomNights = `Cannot exceed ${formatNumber(current.bookableNights)} bookable nights`
    setErrors(next)
    if (Object.keys(next).length) return

    setSaving(true)
    try {
      await apiFetch(`/api/forecasts/${forecastId}/values`, { method: 'POST', body: { ...parsed, reason, expectedRevisionId: currentRevisionId, mode } })
      onSaved()
    } catch (e) {
      if (e instanceof ApiClientError) {
        setErrors(e.fieldErrors)
        if (!Object.keys(e.fieldErrors).length) setFormError(e.message)
      } else setFormError('Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const rows = preview
    ? [
        { label: 'Revenue', value: formatCurrencyCompact(preview.revenue), vsSystem: pct(preview.revenue, system.revenue) },
        { label: 'Occupancy', value: formatPercent(preview.occupancy), vsSystem: preview.occupancy - system.occupancy, pp: true },
        { label: 'Room nights', value: formatNumber(preview.roomNights), vsSystem: pct(preview.roomNights, system.roomNights) },
        { label: 'ADR', value: formatCurrencyCompact(preview.adr), vsSystem: pct(preview.adr, system.adr) },
      ]
    : []

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={mode === 'adjust' ? 'Adjust forecast' : 'Override approved forecast'}
      description={
        mode === 'adjust'
          ? 'Saved as a new revision. The system forecast is kept unchanged.'
          : 'The forecast becomes "Overridden" and needs to be submitted and approved again. The approved version stays on record.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant={mode === 'override' ? 'danger' : 'primary'} onClick={save} loading={saving}>
            {mode === 'adjust' ? 'Save adjustment' : 'Override'}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label="Room nights" inputMode="numeric" value={roomNights} onChange={(e) => setRoomNights(e.target.value)} error={errors.roomNights} hint={`System: ${formatNumber(system.roomNights)}`} />
        <TextField label="ADR (Rp)" inputMode="numeric" value={adr} onChange={(e) => setAdr(e.target.value)} error={errors.adr} hint={`System: ${formatNumber(system.adr)}`} />
        <TextField label="Reservations" inputMode="numeric" value={reservations} onChange={(e) => setReservations(e.target.value)} error={errors.reservations} hint={`System: ${formatNumber(system.reservations)}`} />
      </div>

      <div className="mt-4 rounded-lg border border-line bg-surface-2 p-3">
        <p className="mb-2 text-xs text-ink-muted">Result (calculated)</p>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
          {rows.map((r) => (
            <div key={r.label}>
              <dt className="text-xs text-ink-muted">{r.label}</dt>
              <dd className="tabular">{r.value}</dd>
              <dd className="text-[11px] text-ink-faint tabular">
                vs system {r.pp ? `${r.vsSystem! > 0 ? '+' : ''}${formatNumber(r.vsSystem, 1)} pp` : formatSignedPercent(r.vsSystem)}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <TextArea
        className="mt-4"
        label="Reason (required)"
        placeholder="What do you know that the system doesn't? e.g. a group booking confirmed by an agent"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        error={errors.reason}
        hint={`At least ${REASON_MIN} characters. Visible to everyone reviewing this forecast.`}
        maxLength={1000}
      />
      {formError && <p role="alert" className="mt-3 text-sm text-bad">{formError}</p>}
    </Modal>
  )
}
