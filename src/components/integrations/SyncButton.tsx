'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { apiFetch, ApiClientError } from '@/lib/api-client'

interface Summary {
  status: string
  inserted: number
  updated: number
  unchanged: number
  rejected: number
}

export function SyncButton() {
  const router = useRouter()
  const notify = useToast()
  const [running, setRunning] = useState(false)

  const run = async () => {
    setRunning(true)
    try {
      const s = await apiFetch<Summary>('/api/integrations/pricelabs/sync', { method: 'POST' })
      notify(`Sync ${s.status}: ${s.inserted} new, ${s.updated} updated, ${s.rejected} rejected`, s.status === 'succeeded' ? 'success' : 'info')
      router.refresh()
    } catch (e) {
      notify(e instanceof ApiClientError ? e.message : 'Sync failed', 'error')
    } finally {
      setRunning(false)
    }
  }

  return (
    <Button variant="primary" onClick={run} loading={running}>
      {running ? 'Syncing…' : 'Run sync now'}
    </Button>
  )
}
