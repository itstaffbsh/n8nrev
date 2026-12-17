'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import { apiFetch, ApiClientError } from '@/lib/api-client'

/** `stayOnPage`: refresh the current page after generating instead of opening the forecast. */
export function GenerateButton({ targetMonth, monthLabel, stayOnPage = false }: { targetMonth: string; monthLabel: string; stayOnPage?: boolean }) {
  const router = useRouter()
  const notify = useToast()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const generate = async () => {
    setLoading(true)
    setError(null)
    try {
      const { id } = await apiFetch<{ id: string }>('/api/forecasts', { method: 'POST', body: { targetMonth } })
      notify(`Forecast for ${monthLabel} generated`)
      if (stayOnPage) {
        setOpen(false)
        setLoading(false)
        router.refresh()
      } else {
        router.push(`/forecast/${id}`)
      }
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Could not generate the forecast')
      setLoading(false)
    }
  }

  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>Generate {monthLabel} forecast</Button>
      <ConfirmDialog
        open={open}
        title={`Generate forecast for ${monthLabel}?`}
        confirmLabel="Generate"
        loading={loading}
        error={error}
        onConfirm={generate}
        onCancel={() => setOpen(false)}
      >
        The system calculates a forecast from bookings on the books today, last year&apos;s same month and recent trends.
        It starts as a Draft that you can adjust and submit for approval. The system version is always kept.
      </ConfirmDialog>
    </>
  )
}
