import { Sidebar } from '@/components/layout/Sidebar'
import { permissionsFor } from '@/lib/auth/permissions'
import { requireUser } from '@/server/auth/session'

/** Shell for all signed-in pages. Redirects to /login without a valid session. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser()
  return (
    // overflow-x-clip: while the sidebar pin animation slides <main>, it must not flash a horizontal scrollbar.
    <div className="flex min-h-screen flex-col overflow-x-clip md:flex-row">
      <Sidebar user={{ name: user.name, role: user.role, permissions: permissionsFor(user.role), limitedAreas: user.areaAccess }} />
      {/* data-app-main: the sidebar slides this element when it is pinned / unpinned. */}
      <main data-app-main className="min-w-0 flex-1 px-4 py-5 md:px-6 lg:px-8">{children}</main>
    </div>
  )
}
