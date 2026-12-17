'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { TextArea } from '@/components/ui/FormField'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { apiFetch, ApiClientError } from '@/lib/api-client'
import { reasonSchema } from '@/lib/forecast/schemas'
import type { ForecastActions as Actions, ForecastValues } from '@/lib/forecast/types'
import { ValuesDialog } from './ValuesDialog'

interface Props {
  forecastId: string
  currentRevisionId: string
  current: ForecastValues
  system: ForecastValues
  actions: Actions
}

type Dialog = null | 'adjust' | 'override' | 'submit' | 'approve' | 'return'

/** Workflow buttons. Only actions the server says this user may take are shown. */
export function ForecastActions({ forecastId, currentRevisionId, current, system, actions }: Props) {
  const router = useRouter()
  const notify = useToast()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')

  const close = () => {
    setDialog(null)
    setError(null)
    setNote('')
  }
  const done = (message: string) => {
    close()
    notify(message)
    router.refresh()
  }

  const workflow = async (action: 'submit' | 'approve' | 'return') => {
    if (action === 'return') {
      const check = reasonSchema.safeParse(note)
      if (!check.success) return setError(check.error.issues[0]!.message)
    }
    setLoading(true)
    setError(null)
    try {
      await apiFetch(`/api/forecasts/${forecastId}/workflow`, {
        method: 'POST',
        body: action === 'return' ? { action, expectedRevisionId: currentRevisionId, note } : { action, expectedRevisionId: currentRevisionId },
      })
      done(action === 'submit' ? 'Submitted for review' : action === 'approve' ? 'Forecast approved' : 'Returned to draft')
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  const any = actions.adjust || actions.submit || actions.approve || actions.returnToDraft || actions.override
  if (!any && !actions.approveBlockedReason) return null

  return (
    <div className="flex flex-wrap items-center gap-2">
      {actions.approveBlockedReason && <span className="text-xs text-ink-muted">{actions.approveBlockedReason}</span>}
      {actions.adjust && <Button onClick={() => setDialog('adjust')}>Adjust</Button>}
      {actions.override && <Button variant="danger" onClick={() => setDialog('override')}>Override</Button>}
      {actions.returnToDraft && <Button onClick={() => setDialog('return')}>Return to draft</Button>}
      {actions.submit && <Button variant="primary" onClick={() => setDialog('submit')}>Submit for review</Button>}
      {actions.approve && <Button variant="primary" onClick={() => setDialog('approve')}>Approve</Button>}

      {(dialog === 'adjust' || dialog === 'override') && (
        <ValuesDialog
          open
          mode={dialog}
          forecastId={forecastId}
          currentRevisionId={currentRevisionId}
          current={current}
          system={system}
          onClose={close}
          onSaved={() => done(dialog === 'adjust' ? 'Adjustment saved as a new revision' : 'Forecast overridden')}
        />
      )}
      <ConfirmDialog open={dialog === 'submit'} title="Submit for review?" confirmLabel="Submit" loading={loading} error={error} onConfirm={() => workflow('submit')} onCancel={close}>
        An approver will review the current version. You can&apos;t adjust it while it is under review.
      </ConfirmDialog>
      <ConfirmDialog open={dialog === 'approve'} title="Approve this forecast?" confirmLabel="Approve" loading={loading} error={error} onConfirm={() => workflow('approve')} onCancel={close}>
        The current version becomes the latest approved forecast.
      </ConfirmDialog>
      <Modal
        open={dialog === 'return'}
        onClose={close}
        title="Return to draft"
        description="Tell the team what needs to change."
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={loading}>Cancel</Button>
            <Button variant="primary" onClick={() => workflow('return')} loading={loading}>Return to draft</Button>
          </>
        }
      >
        <TextArea label="Note (required)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
      </Modal>
    </div>
  )
}
