import { NextResponse } from 'next/server'
import { recordAudit } from '@/server/audit'
import { withApi } from '@/server/api'
import { SESSION_COOKIE, deleteSession } from '@/server/auth/session'

export const POST = withApi({}, async ({ db, user, ip }) => {
  await deleteSession(db, user.sessionId)
  await recordAudit(db, { actorId: user.id, actorEmail: user.email, action: 'auth.logout', targetType: 'session', ip })
  const response = NextResponse.json({ ok: true })
  response.cookies.delete(SESSION_COOKIE)
  return response
})
