'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { Menu, MenuHeading, MenuItem } from '@/components/lists/Menu'
import { KebabIcon, ZIcon, ZP } from '@/components/zc/icons'
import { useFavouritePages } from '@/components/zc/ui'

import { UserMenu, type SessionUser } from './UserMenu'

interface SubItem {
  href: string
  label: string
  match: (p: string) => boolean
}
interface RailItem {
  href: string
  label: string
  icon: string
  match: (p: string) => boolean
  /** Opens beside the rail when the pointer or keyboard focus is on the item. */
  sub?: SubItem[]
}

const RAIL: RailItem[] = [
  { href: '/', label: 'Campaigns', icon: ZP.campaigns, match: (p) => p === '/' || p.startsWith('/campaigns') },
  {
    href: '/contacts',
    label: 'Contacts',
    icon: ZP.contacts,
    match: (p) => p.startsWith('/contacts'),
    sub: [
      { href: '/contacts', label: 'All Contacts', match: (p) => p === '/contacts' },
      { href: '/contacts/lists', label: 'Manage Lists', match: (p) => p.startsWith('/contacts/lists') },
      { href: '/contacts/topics', label: 'Manage Topics', match: (p) => p.startsWith('/contacts/topics') },
    ],
  },
  { href: '/templates', label: 'Templates', icon: ZP.library, match: (p) => p.startsWith('/templates') },
  { href: '/reports', label: 'Reports', icon: ZP.reports, match: (p) => p.startsWith('/reports') },
]

/** The pages that were in the old "Settings" section of the sidebar. They open from the gear. */
const SETTINGS: { href: string; label: string; adminOnly?: boolean }[] = [
  { href: '/settings', label: 'Sender profiles' },
  { href: '/suppression', label: 'Do-not-send' },
  { href: '/logs', label: 'Send logs' },
  { href: '/users', label: 'Users', adminOnly: true },
]

/** Pages drawn in the full-width Zoho layout (white page, own header). Other pages keep their own container. */
const isZohoPage = (p: string) => p === '/contacts' || p === '/contacts/lists' || p === '/contacts/topics'

const HEADER_BTN = 'flex h-10 w-10 items-center justify-center text-zc-text hover:text-zc-orange'

/**
 * Staff layout: top bar, dark icon rail on the left with a fly-out for Contacts. Public pages
 * (login, unsubscribe, tracking) render bare, with no staff navigation.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [user, setUser] = useState<SessionUser | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchText, setSearchText] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const favs = useFavouritePages()
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (searching) searchRef.current?.focus()
  }, [searching])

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

  // The sign-in pages draw their own full-screen layout.
  if (isLoginPage) return <>{children}</>

  if (isPublic) {
    return <main className="mx-auto w-full max-w-6xl px-5 py-8">{children}</main>
  }

  const zoho = isZohoPage(pathname)

  function submitSearch(e: React.FormEvent) {
    e.preventDefault()
    const q = searchText.trim()
    router.push(q ? `/contacts?q=${encodeURIComponent(q)}` : '/contacts')
    setSearching(false)
  }

  const brand = (
    <Link href="/" className="flex items-center gap-2.5" aria-label="Envirocare Campaigns home">
      <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-leaf-600" aria-hidden="true">
        <path d="M4 6h16v12H4z M4 7l8 6 8-6" />
      </svg>
      <span className="font-serif text-[20px] leading-none whitespace-nowrap text-brand-700">
        Envirocare <span className="text-leaf-600">Campaigns</span>
      </span>
    </Link>
  )

  const rail = (
    <nav aria-label="Main" className="flex flex-1 flex-col">
      <ul>
        {RAIL.map((item) => {
          const active = item.match(pathname)
          return (
            <li key={item.label} className="group relative">
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-[60px] w-[85px] flex-col items-center gap-[3px] pt-[9px] text-[11px] leading-[13px] text-[#e2ecff] hover:bg-zc-rail-dark focus-visible:bg-zc-rail-dark ${
                  active ? 'bg-zc-rail-dark before:absolute before:top-0 before:left-0 before:h-full before:w-[3px] before:bg-zc-blue' : ''
                }`}
              >
                <ZIcon d={item.icon} size={24} strokeWidth={1.5} />
                {item.label}
              </Link>
              {item.sub && (
                <ul className="absolute top-0 left-[85px] z-50 hidden w-[200px] bg-zc-rail-dark group-focus-within:block group-hover:block">
                  {item.sub.map((s) => (
                    <li key={s.href}>
                      <Link
                        href={s.href}
                        aria-current={s.match(pathname) ? 'page' : undefined}
                        className={`flex h-[45px] items-center px-[19px] text-[13px] text-white hover:bg-white/10 `}
                      >
                        {s.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
      <p className="mt-auto px-2 pb-4 text-center text-[10px] leading-snug text-[#7f93a8]">Internal tool. Client data is confidential.</p>
    </nav>
  )

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 flex h-[49px] items-center gap-3 border-b border-zc-hairline bg-white pr-[17px] pl-4 font-zoho">
        <button type="button" className="mr-1 rounded p-1.5 text-zc-text md:hidden" aria-label="Open menu" onClick={() => setOpen(true)}>
          <ZIcon d="M4 7h16M4 12h16M4 17h16" size={22} />
        </button>
        {brand}

        <div className="ml-auto flex items-center">
          {searching && (
            <form onSubmit={submitSearch} role="search" className="mr-1 flex items-center">
              <input
                ref={searchRef}
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setSearching(false)}
                aria-label="Search contacts"
                placeholder="Search contacts by email or any detail…"
                className="h-8 w-[220px] rounded-[3px] border border-zc-line px-3 text-[14px] text-zc-text placeholder:text-zc-muted focus:border-zc-orange sm:w-[320px]"
              />
            </form>
          )}

          <Menu
            align="right"
            ariaLabel="Create"
            className="mr-2 flex h-6 w-6 items-center justify-center rounded-[3px] bg-zc-plus text-white hover:bg-zc-orange-hover"
            label={<ZIcon d={ZP.plus} size={18} strokeWidth={2.4} />}
          >
            {(close) => (
              <>
                <MenuItem to="/campaigns/new" onClick={close}>
                  Create campaign
                </MenuItem>
                <MenuItem to="/contacts/lists?create=1" onClick={close}>
                  Create list
                </MenuItem>
                <MenuItem to="/contacts?import=1" onClick={close}>
                  Import contacts
                </MenuItem>
                <MenuItem to="/contacts/topics?add=1" onClick={close}>
                  Add topic
                </MenuItem>
              </>
            )}
          </Menu>

          <button type="button" className={HEADER_BTN} aria-label="Search contacts" aria-expanded={searching} onClick={() => setSearching((s) => !s)}>
            <ZIcon d={ZP.search} size={20} />
          </button>

          <Menu align="right" ariaLabel="Settings" className={HEADER_BTN} label={<ZIcon d={ZP.gear} size={20} />}>
            {(close) => (
              <>
                <MenuHeading>Settings</MenuHeading>
                {SETTINGS.filter((s) => !s.adminOnly || user?.role === 'admin').map((s) => (
                  <MenuItem key={s.href} to={s.href} onClick={close}>
                    {s.label}
                  </MenuItem>
                ))}
              </>
            )}
          </Menu>

          <Menu align="right" ariaLabel="Favourite pages" menuClassName="w-64" className={HEADER_BTN} label={<KebabIcon size={20} />}>
            {(close) => (
              <>
                <MenuHeading>Favourite pages</MenuHeading>
                {favs.pages.length === 0 && (
                  <p className="px-4 py-2 text-[13px] text-zc-muted">None yet. Use “Favourite this?” beside the breadcrumb on a Contacts page.</p>
                )}
                {favs.pages.map((p) => (
                  <div key={p.href} className="flex items-center hover:bg-zc-hover">
                    <Link href={p.href} onClick={close} role="menuitem" className="min-w-0 flex-1 truncate px-4 py-2 text-[14px] text-zc-text">
                      {p.title}
                    </Link>
                    <button type="button" aria-label={`Remove ${p.title} from favourites`} className="px-3 text-zc-muted hover:text-red-600" onClick={() => favs.remove(p.href)}>
                      <ZIcon d={ZP.close} size={14} />
                    </button>
                  </div>
                ))}
              </>
            )}
          </Menu>

          <div className="ml-2 flex items-center">
            <UserMenu user={user} />
          </div>
        </div>
      </header>

      <div className="flex">
        {/* desktop rail */}
        <aside className="sticky top-[49px] hidden h-[calc(100vh-49px)] w-[85px] shrink-0 bg-zc-rail font-zoho md:flex">{rail}</aside>

        {/* mobile drawer: the same pages as a list */}
        {open && (
          <div className="fixed inset-0 z-50 md:hidden">
            <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
            <aside className="relative h-full w-64 overflow-y-auto bg-zc-rail py-3 font-zoho text-white">
              {RAIL.map((item) => (
                <div key={item.label}>
                  <Link href={item.href} className={`flex items-center gap-3 px-4 py-3 text-[15px] ${item.match(pathname) ? 'bg-zc-rail-dark font-bold' : ''}`}>
                    <ZIcon d={item.icon} size={22} strokeWidth={1.5} />
                    {item.label}
                  </Link>
                  {item.sub?.map((s) => (
                    <Link key={s.href} href={s.href} className={`block py-2.5 pr-4 pl-14 text-[14px] ${s.match(pathname) ? 'font-bold' : 'text-white/85'}`}>
                      {s.label}
                    </Link>
                  ))}
                </div>
              ))}
              <p className="px-4 pt-4 text-[11px] text-[#7f93a8]">Internal tool. Client data is confidential.</p>
            </aside>
          </div>
        )}

        {zoho ? (
          <main className="min-h-[calc(100vh-49px)] min-w-0 flex-1 bg-white font-zoho text-zc-text">{children}</main>
        ) : (
          <div className="min-w-0 flex-1">
            <main className="mx-auto w-full max-w-6xl px-5 py-8">{children}</main>
          </div>
        )}
      </div>
    </div>
  )
}
