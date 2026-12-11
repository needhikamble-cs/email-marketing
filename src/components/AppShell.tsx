'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import { SidebarLeaves } from '@/components/brand/Art'
import { BrandEmblem, BrandLogo } from '@/components/brand/Logo'
import { FeedbackDialog } from '@/components/FeedbackDialog'
import { Menu, MenuHeading, MenuItem } from '@/components/lists/Menu'
import { KebabIcon, ZIcon, ZP } from '@/components/zc/icons'
import { useFavouritePages } from '@/components/zc/ui'
import type { AppNotification } from '@/lib/notifications'

import { UserMenu, type SessionUser } from './UserMenu'

interface SubItem {
  href: string
  label: string
  match: (p: string) => boolean
  adminOnly?: boolean
}
interface NavItem {
  href: string
  label: string
  icon: string
  match: (p: string) => boolean
  sub?: SubItem[]
}

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: ZP.dashboard, match: (p) => p.startsWith('/dashboard') },
  { href: '/', label: 'Campaigns', icon: ZP.campaigns, match: (p) => p === '/' || p.startsWith('/campaigns') },
  {
    href: '/contacts',
    label: 'Contacts',
    icon: ZP.contacts,
    match: (p) => p.startsWith('/contacts'),
    sub: [
      { href: '/contacts', label: 'All Contacts', match: (p) => p === '/contacts' || /^\/contacts\/(?!lists|topics)/.test(p) },
      { href: '/contacts/lists', label: 'Manage Lists', match: (p) => p.startsWith('/contacts/lists') },
      { href: '/contacts/topics', label: 'Manage Topics', match: (p) => p.startsWith('/contacts/topics') },
    ],
  },
  { href: '/automation', label: 'Automation', icon: ZP.automation, match: (p) => p.startsWith('/automation') },
  {
    href: '/reports/sent',
    label: 'Reports',
    icon: ZP.reports,
    match: (p) => p.startsWith('/reports'),
    sub: [
      // A single campaign's report (/reports/<id>) is reached from Sent Campaigns, so it lights up this entry.
      { href: '/reports/sent', label: 'Sent Campaigns', match: (p) => p === '/reports' || p.startsWith('/reports/sent') || /^\/reports\/(?!campaigns|lists|sms)[^/]+/.test(p) },
      { href: '/reports/campaigns', label: 'Campaign-based Reports', match: (p) => p.startsWith('/reports/campaigns') },
      { href: '/reports/lists', label: 'List-based Reports', match: (p) => p.startsWith('/reports/lists') },
      { href: '/reports/sms', label: 'SMS Campaign-based Reports', match: (p) => p.startsWith('/reports/sms') },
    ],
  },
  {
    href: '/library/images',
    label: 'Library',
    icon: ZP.library,
    match: (p) => p.startsWith('/templates') || p.startsWith('/library'),
    sub: [
      { href: '/library/images', label: 'Images', match: (p) => p.startsWith('/library/images') },
      { href: '/templates', label: 'Email Templates', match: (p) => p.startsWith('/templates') },
      { href: '/library/workflows', label: 'Workflow Templates', match: (p) => p.startsWith('/library/workflows') },
      { href: '/library/forms', label: 'Form Templates', match: (p) => p.startsWith('/library/forms') },
      { href: '/library/attachments', label: 'Attachments', match: (p) => p.startsWith('/library/attachments') },
    ],
  },
  {
    href: '/settings',
    label: 'Settings',
    icon: ZP.gear,
    match: (p) => ['/settings', '/suppression', '/logs', '/users', '/account'].some((s) => p.startsWith(s)),
    sub: [
      { href: '/settings', label: 'Sender profiles', match: (p) => p.startsWith('/settings') },
      { href: '/suppression', label: 'Do-not-send', match: (p) => p.startsWith('/suppression') },
      { href: '/logs', label: 'Send logs', match: (p) => p.startsWith('/logs') },
      { href: '/users', label: 'Users', match: (p) => p.startsWith('/users'), adminOnly: true },
    ],
  },
]

/** Pages that draw their own header (breadcrumb + title row) inside a single card. */
const isHeaderPage = (p: string) =>
  p === '/contacts' || p === '/contacts/lists' || p === '/contacts/topics' || ['/reports/sent', '/reports/campaigns', '/reports/lists', '/reports/sms'].includes(p)

/** One row of the three-dot menu: icon, then label. */
const KEBAB_ROW = 'flex items-center gap-3 px-4 py-2.5 text-[14px] text-zc-text hover:bg-zc-hover'

const ICON_BTN =
  'relative flex h-10 w-10 items-center justify-center rounded-full text-ink-700 transition-colors hover:bg-ice-100 hover:text-brand-700'

function Sidebar({ pathname, user, onNavigate }: { pathname: string; user: SessionUser | null; onNavigate?: () => void }) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})
  return (
    <div className="relative flex h-full flex-col overflow-hidden border-r border-hairline bg-gradient-to-b from-white via-ice-50 to-lav-50 text-ink-700">
      <div className="px-5 pt-5 pb-4">
        <Link href="/dashboard" onClick={onNavigate} className="block transition-opacity hover:opacity-90" aria-label="Envirocare Labs home">
          <BrandLogo className="w-full" priority />
          <span className="mt-2 block text-center text-[11px] font-semibold tracking-[0.16em] text-ink-500 uppercase">Email Campaigns</span>
        </Link>
      </div>

      <nav aria-label="Main" className="relative z-10 flex-1 overflow-y-auto px-3 pb-6">
        <ul className="space-y-1">
          {NAV.map((item) => {
            const active = item.match(pathname)
            const subs = item.sub?.filter((s) => !s.adminOnly || user?.role === 'admin')
            const expanded = Boolean(subs) && (openGroups[item.label] ?? active)
            return (
              <li key={item.label}>
                <div
                  className={`group relative flex items-center rounded-xl transition-colors ${
                    active ? 'bg-gradient-to-r from-brand-100/80 to-ice-100 shadow-[inset_0_0_0_1px_rgba(18,135,90,0.12)]' : 'hover:bg-ice-100/80'
                  }`}
                >
                  {active && <span className="absolute top-2 bottom-2 left-0 w-1 rounded-r-full bg-brand-600" aria-hidden />}
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active && !subs ? 'page' : undefined}
                    className={`flex min-w-0 flex-1 items-center gap-3 px-3.5 py-2.5 text-[14px] font-semibold ${
                      active ? 'text-brand-700' : 'text-ink-700 group-hover:text-ink-900'
                    }`}
                  >
                    <ZIcon d={item.icon} size={20} strokeWidth={1.7} className={active ? 'text-brand-600' : 'text-ink-400 transition-colors group-hover:text-brand-600'} />
                    {item.label}
                  </Link>
                  {subs && (
                    <button
                      type="button"
                      aria-label={`${expanded ? 'Collapse' : 'Expand'} ${item.label}`}
                      aria-expanded={expanded}
                      onClick={() => setOpenGroups((g) => ({ ...g, [item.label]: !expanded }))}
                      className="mr-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-ink-400 transition-colors hover:bg-white hover:text-brand-700"
                    >
                      <ZIcon d={ZP.chevronDown} size={16} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
                    </button>
                  )}
                </div>
                {subs && (
                  // Opens and closes by animating the row height (0fr to 1fr), so the items below slide instead of jumping.
                  // "inert" while closed keeps the hidden links out of the tab order and away from screen readers.
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
                    inert={!expanded}
                  >
                    <div className="min-h-0 overflow-hidden">
                    <ul className="mt-1 mb-1.5 ml-[26px] space-y-0.5 border-l border-hairline pl-3">
                      {subs.map((s, i) => {
                        const on = s.match(pathname)
                        return (
                          <li
                            key={s.href}
                            className={`transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${expanded ? 'translate-x-0 opacity-100' : '-translate-x-1.5 opacity-0'}`}
                            style={{ transitionDelay: expanded ? `${i * 35}ms` : '0ms' }}
                          >
                            <Link
                              href={s.href}
                              onClick={onNavigate}
                              aria-current={on ? 'page' : undefined}
                              className={`block rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
                                on ? 'bg-brand-50 text-brand-700' : 'text-ink-500 hover:bg-ice-100 hover:text-ink-900'
                              }`}
                            >
                              {s.label}
                            </Link>
                          </li>
                        )
                      })}
                    </ul>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </nav>

      <SidebarLeaves className="pointer-events-none absolute -right-6 bottom-8 w-52 opacity-60" />
      <p className="relative z-10 px-5 pb-5 text-[11px] leading-snug text-ink-400">Internal tool. Client data is confidential.</p>
    </div>
  )
}

const TONE_DOT: Record<AppNotification['tone'], string> = {
  error: 'bg-red-500',
  warn: 'bg-amber-500',
  info: 'bg-teal-500',
}

function HelpDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  const steps: [string, string, string][] = [
    ['Add your contacts', 'Import an Excel or CSV sheet into a list, and tag people with topics.', '/contacts/lists'],
    ['Pick or build a template', 'Start from the gallery or paste your own HTML.', '/templates'],
    ['Create a campaign', 'Choose the sender, template and recipients, then review and send.', '/campaigns/new'],
    ['Read the report', 'See delivered, opened, clicked, bounced and unsubscribed.', '/reports'],
  ]
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Help">
      <button type="button" aria-label="Close help" className="absolute inset-0 bg-ink-900/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="card relative w-full max-w-md p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink-900">Getting around</h2>
            <p className="mt-1 text-sm text-ink-500">Four steps from a sheet of contacts to a sent campaign.</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-1.5 text-ink-500 hover:bg-ice-100">
            <ZIcon d={ZP.close} size={18} />
          </button>
        </div>
        <ol className="mt-4 space-y-3">
          {steps.map(([t, d, href], i) => (
            <li key={t}>
              <Link href={href} onClick={onClose} className="flex gap-3 rounded-xl p-2 hover:bg-ice-50">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[13px] font-bold text-brand-700">{i + 1}</span>
                <span>
                  <span className="block text-sm font-semibold text-ink-900">{t}</span>
                  <span className="block text-[13px] text-ink-500">{d}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
        <p className="mt-4 rounded-xl bg-ice-50 px-3 py-2 text-[13px] text-ink-500">
          Sender passwords, bounce settings and the public address are set up by IT. See Settings, or ask your administrator.
        </p>
      </div>
    </div>
  )
}

/**
 * Staff layout: light sidebar, top bar and a soft page. Public pages (login, unsubscribe,
 * tracking) render bare, with no staff navigation.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [favsOpen, setFavsOpen] = useState(false)
  const [user, setUser] = useState<SessionUser | null>(null)
  const [notes, setNotes] = useState<AppNotification[]>([])
  const [searchText, setSearchText] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const favs = useFavouritePages()
  useEffect(() => setOpen(false), [pathname])

  // The campaign wizard auto-saves in the background and quietly changes its address from
  // /campaigns/new to /campaigns/<id>. Keying on the address would rebuild the wizard
  // mid-typing, so all campaign pages share one key. The page keys the wizard itself.
  const pageKey = pathname.startsWith('/campaigns/') ? '/campaigns/wizard' : pathname

  const isLoginPage = pathname === '/login' || pathname === '/admin/login'
  const isPublic = isLoginPage || pathname.startsWith('/u/') || pathname.startsWith('/t/')

  useEffect(() => {
    if (isPublic) return
    void fetch('/api/auth/session')
      .then((r) => r.json())
      .then((s) =>
        setUser(
          s?.user
            ? { name: s.user.name ?? '', email: s.user.email ?? '', role: s.user.role === 'admin' ? 'admin' : 'user' }
            : null,
        ),
      )
      .catch(() => {})
  }, [isPublic])

  const loadNotes = useCallback(() => {
    void fetch('/api/notifications')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setNotes(d.items ?? []))
      .catch(() => {})
  }, [])
  useEffect(() => {
    if (isPublic) return
    loadNotes()
    const t = window.setInterval(loadNotes, 120_000)
    return () => window.clearInterval(t)
  }, [isPublic, loadNotes, pathname])

  // The sign-in pages draw their own full-screen layout.
  if (isLoginPage) return <>{children}</>
  if (isPublic) return <main className="mx-auto w-full max-w-6xl px-5 py-8">{children}</main>

  const headerPage = isHeaderPage(pathname)
  const attention = notes.filter((n) => n.tone !== 'info').length

  function submitSearch(e: React.FormEvent) {
    e.preventDefault()
    const q = searchText.trim()
    router.push(q ? `/contacts?q=${encodeURIComponent(q)}` : '/contacts')
    searchRef.current?.blur()
  }

  return (
    <div className="page-bg min-h-screen">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[236px] lg:block">
        <Sidebar pathname={pathname} user={user} />
      </aside>

      {/* mobile and tablet drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-ink-900/50" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-[272px] max-w-[85vw]">
            <Sidebar pathname={pathname} user={user} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-[236px]">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-hairline bg-white/80 px-4 backdrop-blur-md sm:px-6">
          <button type="button" className={`${ICON_BTN} lg:hidden`} aria-label="Open menu" onClick={() => setOpen(true)}>
            <ZIcon d="M4 7h16M4 12h16M4 17h16" size={22} />
          </button>
          <Link href="/dashboard" className="mr-1 max-[359px]:hidden lg:hidden" aria-label="Envirocare home">
            <BrandEmblem size={30} className="sm:hidden" />
            <BrandLogo className="hidden w-[118px] sm:block" priority />
          </Link>

          <form onSubmit={submitSearch} role="search" className="relative mx-auto hidden max-w-[460px] flex-1 sm:block lg:mx-0 lg:ml-2">
            <ZIcon d={ZP.search} size={17} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-400" />
            <input
              ref={searchRef}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              aria-label="Search contacts"
              placeholder="Search contacts by email or any detail…"
              className="h-10 w-full rounded-full border border-hairline bg-ice-50 pr-4 pl-10 text-[13.5px] text-ink-900 placeholder:text-ink-400 focus:border-brand-400 focus:bg-white"
            />
          </form>

          <div className="ml-auto flex items-center gap-0.5">
            <Menu
              align="right"
              ariaLabel="Create"
              menuClassName="w-52 !rounded-xl !border-hairline !shadow-[var(--shadow-pop)]"
              className="mr-1 flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-brand-600 to-teal-600 px-4 text-[13px] font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-px hover:shadow-[0_8px_18px_-8px_rgba(18,135,90,0.65)] active:scale-[0.97]"
              label={
                <>
                  <ZIcon d={ZP.plus} size={16} strokeWidth={2.4} /> <span className="hidden sm:inline">Create</span>
                </>
              }
            >
              {(close) => (
                <>
                  <MenuItem to="/campaigns/new" onClick={close}>Create campaign</MenuItem>
                  <MenuItem to="/templates/new" onClick={close}>Create template</MenuItem>
                  <MenuItem to="/contacts/lists?create=1" onClick={close}>Create list</MenuItem>
                  <MenuItem to="/contacts?import=1" onClick={close}>Import contacts</MenuItem>
                  <MenuItem to="/contacts/topics?add=1" onClick={close}>Add topic</MenuItem>
                </>
              )}
            </Menu>

            <button type="button" className={`${ICON_BTN} sm:hidden`} aria-label="Search contacts" onClick={() => router.push('/contacts')}>
              <ZIcon d={ZP.search} size={20} />
            </button>

            <Menu
              align="right"
              ariaLabel={attention ? `Notifications, ${attention} need attention` : 'Notifications'}
              menuClassName="w-80 !rounded-xl !border-hairline !shadow-[var(--shadow-pop)]"
              className={ICON_BTN}
              label={
                <>
                  <ZIcon d={ZP.bell} size={20} />
                  {attention > 0 && <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />}
                </>
              }
            >
              {(close) => (
                <>
                  <MenuHeading>Notifications</MenuHeading>
                  {notes.length === 0 && <p className="px-4 py-3 text-[13px] text-ink-500">Nothing needs your attention.</p>}
                  <div className="max-h-80 overflow-y-auto">
                    {notes.map((n) => (
                      <Link key={n.id} href={n.href} role="menuitem" onClick={close} className="flex gap-3 px-4 py-2.5 hover:bg-ice-50">
                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${TONE_DOT[n.tone]}`} />
                        <span className="min-w-0">
                          <span className="block text-[13px] font-semibold text-ink-900">{n.title}</span>
                          <span className="block text-[12px] text-ink-500">{n.detail}</span>
                        </span>
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </Menu>

            <button type="button" className={ICON_BTN} aria-label="Help" onClick={() => setHelpOpen(true)}>
              <ZIcon d={ZP.help} size={20} />
            </button>

            <Menu align="right" ariaLabel="More options" menuClassName="w-64 max-w-[calc(100vw-1.5rem)] !rounded-xl !border-hairline !shadow-[var(--shadow-pop)]" className={ICON_BTN} label={<KebabIcon size={20} />}>
              {(close) => (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    aria-expanded={favsOpen}
                    onClick={() => setFavsOpen((o) => !o)}
                    className={`${KEBAB_ROW} w-full`}
                  >
                    <ZIcon d={ZP.heart} size={18} className="shrink-0 text-brand-600" />
                    <span className="flex-1 text-left">Favorites</span>
                    {favs.pages.length > 0 && <span className="rounded-full bg-ice-100 px-2 py-0.5 text-[11px] font-semibold text-ink-700">{favs.pages.length}</span>}
                    <ZIcon d={ZP.chevronDown} size={15} className={`shrink-0 text-ink-400 transition-transform ${favsOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {favsOpen && (
                    <div className="mx-2 mb-1 rounded-lg bg-ice-50 py-1">
                      {favs.pages.length === 0 && (
                        <p className="px-3 py-2 text-[13px] text-ink-500">None yet. Use “Favourite this?” beside the breadcrumb on a Contacts page.</p>
                      )}
                      {favs.pages.map((p) => (
                        <div key={p.href} className="flex items-center hover:bg-white">
                          <Link href={p.href} onClick={close} role="menuitem" className="min-w-0 flex-1 truncate px-3 py-1.5 text-[13.5px] text-zc-text">
                            {p.title}
                          </Link>
                          <button type="button" aria-label={`Remove ${p.title} from favourites`} className="px-2.5 text-zc-muted hover:text-red-600" onClick={() => favs.remove(p.href)}>
                            <ZIcon d={ZP.close} size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <Link href="/library/images" role="menuitem" onClick={close} className={KEBAB_ROW}>
                    <ZIcon d={ZP.folder} size={18} className="shrink-0 text-brand-600" />
                    Folders
                  </Link>
                  <Link href="/calendar" role="menuitem" onClick={close} className={KEBAB_ROW}>
                    <ZIcon d={ZP.calendar} size={18} className="shrink-0 text-brand-600" />
                    Calendar
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close()
                      setFeedbackOpen(true)
                    }}
                    className={`${KEBAB_ROW} w-full`}
                  >
                    <ZIcon d={ZP.feedback} size={18} className="shrink-0 text-brand-600" />
                    Feedback
                  </button>
                </>
              )}
            </Menu>

            <div className="ml-1.5 flex items-center">
              <UserMenu user={user} />
            </div>
          </div>
        </header>

        <main className={`mx-auto w-full min-w-0 px-4 py-6 sm:px-6 ${headerPage ? 'max-w-[1500px]' : 'max-w-[1360px]'}`}>
          {/* keyed by page, so every navigation plays the short fade-and-rise */}
          {headerPage ? (
            <div key={pageKey} className="card rise-in font-zoho text-zc-text">
              {children}
            </div>
          ) : (
            <div key={pageKey} className="rise-in">
              {children}
            </div>
          )}
        </main>
      </div>

      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
      {feedbackOpen && <FeedbackDialog page={pathname} onClose={() => setFeedbackOpen(false)} />}
    </div>
  )
}
