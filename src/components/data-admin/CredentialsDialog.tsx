'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'

interface Props {
  open: boolean
  title: string
  email: string
  password: string
  onClose: () => void
}

/** Shows the newly set password once so the admin can copy and share it privately. */
export function CredentialsDialog({ open, title, email, password, onClose }: Props) {
  const [copiedField, setCopiedField] = useState<'password' | 'both' | null>(null)

  const copy = async (text: string, which: 'password' | 'both') => {
    await navigator.clipboard.writeText(text)
    setCopiedField(which)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={() => copy(`Email: ${email}\nPassword: ${password}`, 'both')}>
            {copiedField === 'both' ? 'Copied all ✓' : 'Copy email & password'}
          </Button>
          <Button variant="primary" onClick={onClose}>Done</Button>
        </>
      }
    >
      <p className="text-sm text-ink-muted">
        Share this password privately with the user. It is stored hashed and will not be shown again once you close this dialog.
      </p>
      <div className="mt-4 space-y-3">
        <div>
          <span className="mb-1 block text-xs font-bold text-ink">Email</span>
          <input
            readOnly
            value={email}
            aria-label="User email"
            onFocus={(e) => e.target.select()}
            className="h-9 w-full rounded-lg border border-line-strong bg-surface-2 px-3 text-xs text-ink"
          />
        </div>
        <div>
          <span className="mb-1 block text-xs font-bold text-ink">Password</span>
          <div className="flex gap-2">
            <input
              readOnly
              value={password}
              aria-label="New password"
              onFocus={(e) => e.target.select()}
              className="h-9 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface-2 px-3 font-mono text-xs text-ink"
            />
            <Button onClick={() => copy(password, 'password')}>{copiedField === 'password' ? 'Copied ✓' : 'Copy'}</Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
