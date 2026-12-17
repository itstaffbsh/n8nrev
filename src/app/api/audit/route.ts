import { NextResponse } from 'next/server'
import { withApi } from '@/server/api'
import { listAudit, auditQuerySchema } from '@/server/audit-query'

/** GET /api/audit?action=user.&limit=100&before=<id> - newest first. */
export const GET = withApi({ permission: 'audit:view' }, async ({ request, db }) => {
  const query = auditQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams))
  return NextResponse.json({ entries: await listAudit(db, query) })
})
