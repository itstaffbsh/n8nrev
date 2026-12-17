'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { TextArea } from '@/components/ui/FormField'
import { apiFetch, ApiClientError } from '@/lib/api-client'

export function CommentForm({ forecastId }: { forecastId: string }) {
  const router = useRouter()
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return
    setSaving(true)
    setError(null)
    try {
      await apiFetch(`/api/forecasts/${forecastId}/comments`, { method: 'POST', body: { body } })
      setBody('')
      router.refresh()
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not post the comment')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-2">
      <TextArea label="Add a comment" value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} error={error ?? undefined} placeholder="Notes, questions or context for the team" />
      <div className="flex justify-end">
        <Button type="submit" size="sm" loading={saving} disabled={!body.trim()}>Post comment</Button>
      </div>
    </form>
  )
}
