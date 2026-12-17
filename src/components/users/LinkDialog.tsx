'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'

/**
 * Shows a one-time password link once. No email service is configured, so the admin passes it
 * to the user through a trusted channel. The link is not stored anywhere readable.
 */
export function LinkDialog({ open, title, path, hours, onClose }: { open: boolean; title: string; path: string; hours: number; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const url = typeof window === 'undefined' ? path : `${window.location.origin}${path}`

  const copy = async () => {
    await navigator.clipboard.writeText(url)
    setCopied(true)
  }

  return (
    <Modal open={open} onClose={onClose} title={title} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <p className="text-sm text-ink-muted">
        Send this link to the user privately. It works once and expires in {hours} hour{hours > 1 ? 's' : ''}. It won&apos;t be shown again.
      </p>
      <div className="mt-3 flex gap-2">
        <input readOnly value={url} aria-label="Password link" onFocus={(e) => e.target.select()} className="h-9 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface-2 px-3 text-xs text-ink" />
        <Button onClick={copy}>{copied ? 'Copied ✓' : 'Copy'}</Button>
      </div>
    </Modal>
  )
}
