'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ROLE_LABELS, type Permission, type Role } from '@/lib/auth/permissions'
import { apiFetch } from '@/lib/api-client'

interface NavItem {
  href: string
  label: string
  icon: string
  permission: Permission
}

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', permission: 'dashboard:view', icon: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z' },
  { href: '/performance', label: 'Performance Details', permission: 'dashboard:view', icon: 'M4 20V11M10 20V5M16 20v-8M22 20H2' },
  { href: '/forecast', label: 'Forecast', permission: 'forecast:view', icon: 'M3 17l6-6 4 4 8-8M15 7h6v6' },
  { href: '/forecast-new', label: 'Forecast_New', permission: 'forecast:view', icon: 'M3 3v18h18M7 15l3-3 3 2 5-6M17 8h2v2' },
  { href: '/users', label: 'Users', permission: 'users:view', icon: 'M16 11a4 4 0 10-8 0 4 4 0 008 0zM4 21a8 8 0 0116 0' },
  { href: '/audit', label: 'Audit log', permission: 'audit:view', icon: 'M9 5h10M9 12h10M9 19h10M4 5h.01M4 12h.01M4 19h.01' },
  { href: '/integrations', label: 'Data sync', permission: 'integrations:view', icon: 'M4 4v6h6M20 20v-6h-6M5.5 15a7 7 0 0012.4 2.5M18.5 9A7 7 0 006.1 6.5' },
]

const SIGN_OUT_ICON = 'M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 17l-5-5 5-5M5 12h11'

export interface NavUser {
  name: string
  role: Role
  permissions: Permission[]
  limitedAreas: string[] | null
}

function useVisibleNav(user: NavUser) {
  const pathname = usePathname()
  return NAV.filter((item) => user.permissions.includes(item.permission)).map((item) => ({
    ...item,
    active: pathname === item.href || pathname.startsWith(`${item.href}/`),
  }))
}

function useSignOut() {
  const [busy, setBusy] = useState(false)
  const signOut = async () => {
    setBusy(true)
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' })
    } finally {
      // Full page load on purpose: drops every cached page of the signed-out user.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/login')
    }
  }
  return { busy, signOut }
}

function NavIcon({ d }: { d: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  )
}

/* Pinned state of the rail, kept in localStorage so it survives reloads. useSyncExternalStore keeps
   server render (never pinned) and the browser in step without a hydration mismatch. */
const PIN_KEY = 'sidebar-pinned'
const PIN_EVENT = 'sidebar-pinned-change'
function subscribePinned(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(PIN_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(PIN_EVENT, onChange)
  }
}
function usePinned() {
  const pinned = useSyncExternalStore(subscribePinned, () => localStorage.getItem(PIN_KEY) === '1', () => false)
  const setPinned = (value: boolean) => {
    localStorage.setItem(PIN_KEY, value ? '1' : '0')
    window.dispatchEvent(new Event(PIN_EVENT))
  }
  return [pinned, setPinned] as const
}

// Rail widths (Tailwind w-[72px] / w-60) and the open/close motion, shared by CSS and the page slide.
const RAIL_CLOSED = 72
const RAIL_OPEN = 240
const RAIL_MS = 300
const RAIL_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)'

/* Rail styling. The rail is 72px wide collapsed (12px padding + 4px row padding + 40px icon tile).
   It opens (data-open) while hovered or pinned, and while a keyboard user has focus inside it.

   Opening and closing never animate a width. The panel is always 240px wide and seen through a
   "window": the window slides left by 168px to close while its contents slide right by the same
   amount, with the same timing, so the icons stay put and only the window's edge moves. Both are
   transforms, which the GPU runs without re-laying out anything, so they stay smooth even while the
   page is busy resizing its charts.
   Because rows keep their full width when closed, full-row backgrounds only show while open; when
   closed the icon tile carries them instead. */
const RAIL_HIDDEN = RAIL_OPEN - RAIL_CLOSED // 168px
const SPRING = 'ease-[cubic-bezier(0.34,1.56,0.64,1)]'
const ROW = `group/item flex items-center gap-3 rounded-xl p-1 outline-none transition-[background-color,color,scale,translate,box-shadow] duration-300 ${SPRING} focus-visible:ring-2 focus-visible:ring-accent/60`
const TILE_BASE = `flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-[scale,translate,background-color,border-color,box-shadow,color] ${SPRING}`
// Default: the icon tile "pops" with a slight overshoot when its row is hovered.
const TILE = `${TILE_BASE} duration-300 motion-safe:group-hover/item:-translate-y-0.5 motion-safe:group-hover/item:scale-[1.15]`
// Unselected pages: the whole row pops up, and the icon tile lights up and grows with a slight overshoot.
const ROW_POP =
  'motion-safe:hover:-translate-y-0.5 motion-safe:hover:scale-[1.03] group-data-open/rail:hover:bg-white/[0.08] group-data-open/rail:hover:shadow-[0_8px_24px_rgba(0,0,0,0.5)]'
const TILE_POP = `${TILE_BASE} duration-300 group-hover/item:bg-white/10 motion-safe:group-hover/item:scale-[1.2]`
// Goes on an inner span, so it doesn't fight LABEL's open/close transition.
const TEXT_POP = `inline-block origin-left transition-[scale] duration-300 ${SPRING} motion-safe:group-hover/item:scale-[1.06]`
// Labels fade and slide in once the rail has started to open.
const LABEL =
  'min-w-0 truncate whitespace-nowrap pr-2 opacity-0 -translate-x-2 transition-[opacity,translate] duration-200 group-data-open/rail:translate-x-0 group-data-open/rail:opacity-100 group-data-open/rail:delay-100'

function Rail({ user }: { user: NavUser }) {
  const items = useVisibleNav(user)
  const { busy, signOut } = useSignOut()
  const pathname = usePathname()
  const onAccount = pathname === '/account' || pathname.startsWith('/account/')
  const [pinned, setPinned] = usePinned()
  const [hovered, setHovered] = useState(false)
  // Set after a click that should close the rail while the mouse is still over it; cleared on mouse leave.
  const [suppressed, setSuppressed] = useState(false)
  // Keyboard focus inside the rail opens it (mouse clicks don't count: they aren't :focus-visible).
  const [keyboardFocus, setKeyboardFocus] = useState(false)
  const open = pinned || keyboardFocus || (hovered && !suppressed)

  // Pinning changes the page's width. Animating that width would re-layout the page (and resize every
  // chart) on each frame, which stutters. Instead the page jumps to its new size in one step, and is
  // then slid from where it was to where it now is with a transform, which runs on the GPU.
  const pendingShift = useRef<number | null>(null)
  const togglePinned = () => {
    pendingShift.current = pinned ? -(RAIL_OPEN - RAIL_CLOSED) : RAIL_OPEN - RAIL_CLOSED
    setSuppressed(pinned) // unpinning closes it right away; pinning keeps it open
    setPinned(!pinned)
  }
  useLayoutEffect(() => {
    const shift = pendingShift.current
    pendingShift.current = null
    if (!shift || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    document
      .querySelector<HTMLElement>('[data-app-main]')
      ?.animate([{ transform: `translateX(${-shift}px)` }, { transform: 'translateX(0)' }], { duration: RAIL_MS, easing: RAIL_EASING })
  }, [pinned])
  // Picking a page closes the rail unless it is pinned.
  const closeAfterNavigate = () => {
    if (!pinned) setSuppressed(true)
  }

  const initials = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')

  return (
    // Pinned: the rail takes its full width in the layout and pushes the page over.
    // Hover-open: it slides over the page instead, with a shadow.
    <aside
      className={`sticky top-0 z-40 hidden h-screen shrink-0 md:block ${pinned ? 'w-60' : 'w-[72px]'}`}
    >
      <div
        data-open={open || undefined}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => {
          setHovered(false)
          setSuppressed(false)
        }}
        onFocus={(e) => setKeyboardFocus(e.target.matches(':focus-visible'))}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setKeyboardFocus(false)
        }}
        style={{ '--rail-hidden': `${RAIL_HIDDEN}px` } as React.CSSProperties}
        // The window: closed, it sits 168px off-screen to the left, so only its last 72px show.
        className={`group/rail absolute inset-y-0 left-0 w-60 -translate-x-(--rail-hidden) overflow-hidden border-r border-white/[0.06] bg-surface-2/60 backdrop-blur-xl transition-[translate] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] data-open:translate-x-0 motion-reduce:transition-none ${
          pinned ? '' : 'data-open:shadow-[8px_0_32px_rgba(0,0,0,0.55)]'
        }`}
      >
        {/* The contents: shifted back by the same 168px, so on screen they never move. */}
        <div className="flex h-full w-60 translate-x-(--rail-hidden) flex-col px-3 py-4 transition-[translate] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-open/rail:translate-x-0 motion-reduce:transition-none">
          <button
            type="button"
            onClick={togglePinned}
            aria-expanded={pinned}
            aria-label={pinned ? 'Collapse sidebar' : 'Keep sidebar open'}
            title={pinned ? 'Collapse sidebar' : 'Keep sidebar open'}
            className={`${ROW} relative mb-3 text-left`}
          >
            <span aria-hidden className={`${TILE} bg-accent-strong text-base font-bold text-black`}>V</span>
            <span className={`${LABEL} text-sm font-bold leading-tight`}>
              Villa Performance
              <span className="block text-[11px] font-normal text-ink-muted">Revenue &amp; Forecast</span>
            </span>
            {/* « when pinned (click to collapse), » when not (click to keep open). */}
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className={`absolute right-2 h-4 w-4 text-ink-muted opacity-0 transition-[opacity,rotate] duration-300 group-hover/item:text-ink group-data-open/rail:opacity-100 ${pinned ? '' : 'rotate-180'}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" />
            </svg>
          </button>

          <div aria-hidden className="mx-2 mb-3 border-t border-white/10" />

          <nav aria-label="Main" className="flex flex-col gap-1.5">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? 'page' : undefined}
                onClick={closeAfterNavigate}
                className={`${ROW} text-sm ${item.active ? 'font-bold text-accent group-data-open/rail:bg-accent-strong/15' : `text-ink-muted hover:text-ink ${ROW_POP}`}`}
              >
                <span className={item.active ? `${TILE_BASE} duration-300 bg-accent-strong/15 group-data-open/rail:bg-transparent` : TILE_POP}>
                  <NavIcon d={item.icon} />
                </span>
                <span className={LABEL}>
                  <span className={item.active ? undefined : TEXT_POP}>{item.label}</span>
                </span>
              </Link>
            ))}
          </nav>

          <div className="mt-auto flex flex-col gap-1.5 border-t border-white/10 pt-3">
            {/* On the account page, and while pressed: the avatar ring glows in the accent blue and the name turns blue. */}
            <Link
              href="/account"
              aria-label="My account"
              aria-current={onAccount ? 'page' : undefined}
              onClick={closeAfterNavigate}
              className={`${ROW} text-ink group-data-open/rail:hover:bg-white/[0.06]`}
            >
              <span
                aria-hidden
                className={`${TILE} rounded-full border bg-white/[0.06] text-xs font-bold ${
                  onAccount
                    ? 'border-accent text-accent shadow-[0_0_10px_rgba(138,180,248,0.7)]'
                    : 'border-white/15 group-active/item:border-accent group-active/item:text-accent group-active/item:shadow-[0_0_10px_rgba(138,180,248,0.7)]'
                }`}
              >
                {initials || '?'}
              </span>
              <span className={LABEL}>
                <span
                  className={`block truncate text-sm font-bold transition-colors duration-300 ${onAccount ? 'text-accent' : 'group-active/item:text-accent'}`}
                >
                  {user.name}
                </span>
                <span className="block truncate text-xs text-ink-muted">
                  {ROLE_LABELS[user.role]}
                  {user.limitedAreas && <span title={user.limitedAreas.join(', ')}> · {user.limitedAreas.length} area{user.limitedAreas.length > 1 ? 's' : ''}</span>}
                </span>
              </span>
            </Link>
            <button
              type="button"
              onClick={signOut}
              disabled={busy}
              // Red icon at rest; on hover / press / while signing out the icon turns white on a soft red row.
              className={`${ROW} text-left text-sm hover:text-ink group-data-open/rail:hover:bg-bad/15 group-data-open/rail:active:bg-bad/25 ${busy ? 'text-ink group-data-open/rail:bg-bad/15' : 'text-ink-muted'}`}
            >
              <span className={`${TILE} ${busy ? 'bg-bad/15 text-white group-data-open/rail:bg-transparent' : 'text-bad group-hover/item:text-white group-active/item:text-white'}`}>
                <NavIcon d={SIGN_OUT_ICON} />
              </span>
              <span className={LABEL}>{busy ? 'Signing out…' : 'Sign out'}</span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  )
}

/** Small-screen bar: a horizontal row of links, unchanged from before. */
function MobileBar({ user }: { user: NavUser }) {
  const items = useVisibleNav(user)
  const { busy, signOut } = useSignOut()
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-line bg-surface px-3 py-2 md:hidden">
      <nav aria-label="Main" className="flex gap-1">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={item.active ? 'page' : undefined}
            className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
              item.active ? 'bg-accent-strong/15 font-bold text-accent' : 'text-ink-muted hover:bg-white/5 hover:text-ink'
            }`}
          >
            <NavIcon d={item.icon} />
            {item.label}
          </Link>
        ))}
      </nav>
      <Link href="/account" className="ml-auto shrink-0 px-2 text-xs text-accent">Account</Link>
      <button type="button" onClick={signOut} disabled={busy} className="shrink-0 px-2 text-xs text-ink-muted hover:text-ink">
        {busy ? 'Signing out…' : 'Sign out'}
      </button>
    </div>
  )
}

/** Icon rail on desktop (expands on hover), horizontal bar on small screens. Only shows pages the user's role allows. */
export function Sidebar({ user }: { user: NavUser }) {
  return (
    <>
      <Rail user={user} />
      <MobileBar user={user} />
    </>
  )
}
