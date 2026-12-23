'use client'

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useTransition, type MouseEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { BrandLogo, BrandSymbol } from '@/components/brand/Brand'
import { IconButton } from '@/components/ui/Button'
import CommandPalette, { type LoadPaletteIndex } from '@/components/ui/CommandPalette'
import Icon from '@/components/ui/Icon'
import { isDialogOpen, isPlainShortcut } from '@/lib/ui/keyboard'
import type { PaletteItem } from '@/lib/ui/palette'
import { storeSidebarCollapsed } from '@/lib/ui/sidebar'
import { chooseTheme, currentTheme } from '@/lib/ui/theme'
import { ACCOUNT_ROUTE, locate, visibleNavigation, type NavigationCounts } from './navigation'
import ShellProvider, { newestCounts, newestSources, useShellState } from './ShellContext'
import SidebarNav, { Pending, TabBar } from './SidebarNav'
import StatusBar, { type SourceReading } from './StatusBar'
import TopBar from './TopBar'
import { useClock } from './useClock'
import styles from './AppShell.module.css'

export type AppShellProps = {
  children: ReactNode
  /** From `/v1/admin/me`. They hide links and never authorise anything. */
  permissions: readonly string[]
  /** The name shown for the signed-in person. Null shows "Your account". */
  accountName: string | null
  environment: string | null
  /** The server's clock when it rendered the layout, as an ISO instant. It also dates `counts`. */
  now: string
  /** By route. LayoutData replaces both once it arrives, and a page replaces its part with ShellData. */
  counts?: NavigationCounts
  sources?: readonly SourceReading[]
  /** The saved choice: `parseSidebarCollapsed(cookie)`. */
  initialCollapsed?: boolean
  /** From a client component or a server action. Without it the search only finds pages. */
  loadIndex?: LoadPaletteIndex
  searchLabel?: string
}

const DRAWER_QUERY = '(max-width: 1199px)'
const NO_COUNTS: NavigationCounts = {}
const NO_SOURCES: readonly SourceReading[] = []

function subscribeToWidth(onChange: () => void) {
  const query = window.matchMedia?.(DRAWER_QUERY)
  query?.addEventListener('change', onChange)
  return () => query?.removeEventListener('change', onChange)
}

const isNarrow = () => window.matchMedia?.(DRAWER_QUERY).matches ?? false

export default function AppShell(props: AppShellProps) {
  return <ShellProvider now={props.now}><Shell {...props} /></ShellProvider>
}

function Shell({
  children, permissions, accountName, environment, now: serverNow, counts: layoutCounts = NO_COUNTS, sources: layoutSources = NO_SOURCES,
  initialCollapsed = false, loadIndex, searchLabel = 'Ticker, job, run or account',
}: AppShellProps) {
  const pathname = usePathname()
  const router = useRouter()
  const now = useClock(serverNow)
  const page = useShellState()
  const drawerId = useId()
  const drawer = useRef<HTMLElement>(null)
  const drawerOpener = useRef<Element | null>(null)
  const [collapsed, setCollapsed] = useState(initialCollapsed)
  const [searching, setSearching] = useState(false)
  const [found, setFound] = useState<string | null>(null)
  const [opening, startOpening] = useTransition()
  // The drawer belongs to the page it was opened on, so going to another one closes it.
  const [drawerPath, setDrawerPath] = useState<string | null>(null)
  const narrow = useSyncExternalStore(subscribeToWidth, isNarrow, () => false)
  // A drawer left open when the window grows must not come back when it shrinks.
  // Nor on the way back to the page where it was open.
  if (drawerPath !== null && (!narrow || drawerPath !== pathname)) setDrawerPath(null)
  const drawerOpen = narrow && drawerPath === pathname

  const location = locate(pathname)
  const goingTo = opening && found !== null ? found.split(/[?#]/)[0] : null
  const going = goingTo === null ? null : locate(goingTo)
  const groups = useMemo(() => visibleNavigation(permissions), [permissions])
  const layout = page.layout ?? { counts: layoutCounts, sources: layoutSources, at: serverNow }
  const counts = newestCounts(layout, page.counts)
  const sources = newestSources(layout.sources, page.sources)
  const palettePages = useMemo<PaletteItem[]>(() => [
    ...groups.flatMap(group => group.entries.map(entry => ({
      type: 'Page' as const, name: entry.label, href: entry.href, identifier: group.direct ? undefined : group.label,
    }))),
    { type: 'Page', name: 'Account', href: ACCOUNT_ROUTE },
  ], [groups])

  function closeDrawer() {
    setDrawerPath(null)
  }

  // Another page closes it when it arrives, and until then its link is marked. This one changes no route.
  function closeOnThisPage(event: MouseEvent) {
    const link = event.target instanceof Element ? event.target.closest('a') : null
    if (link?.getAttribute('href') === pathname) closeDrawer()
  }

  function openFound(href: string) {
    setFound(href)
    startOpening(() => router.push(href))
  }

  function toggleSidebar() {
    if (isNarrow()) {
      if (drawerOpen) return closeDrawer()
      drawerOpener.current = document.activeElement
      setDrawerPath(pathname)
      return
    }
    setCollapsed(!collapsed)
    storeSidebarCollapsed(!collapsed)
  }

  useEffect(() => {
    if (!drawerOpen) return
    const node = drawer.current
    const target = node?.querySelector<HTMLElement>('[data-form="full"] [aria-current]') ?? node?.querySelector<HTMLElement>('[data-form="full"] a')
    target?.focus()
    return () => {
      const opener = drawerOpener.current
      // Only when the focus was lost with the drawer: a click elsewhere keeps its own.
      const lost = document.activeElement === document.body || node?.contains(document.activeElement)
      if (lost && opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [drawerOpen])

  const keys = useRef<(event: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    keys.current = event => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
        // Always ours: otherwise the browser takes it for its own search.
        event.preventDefault()
        if (!event.repeat && !isDialogOpen()) setSearching(true)
        return
      }
      if (event.key === 'Escape' && drawerOpen && !event.defaultPrevented && !isDialogOpen()) {
        event.preventDefault()
        return closeDrawer()
      }
      if (drawerOpen || !isPlainShortcut(event)) return
      if (event.key === '[') {
        if (event.repeat) return
        event.preventDefault()
        return toggleSidebar()
      }
      if (page.press(event.key)) event.preventDefault()
    }
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keys.current(event)
    // On window, after the components: one that answers to a key stops it at the document.
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  return (
    <>
      <a className={styles.skip} href="#content" inert={drawerOpen}>Skip to content</a>
      <div className={styles.shell} data-collapsed={collapsed || undefined} data-drawer={drawerOpen || undefined}>
        <aside ref={drawer} id={drawerId} className={styles.sidebar} aria-label="Navigation" onClick={closeOnThisPage}>
          <div className={styles.brand}>
            <Link href="/" className={styles.home} aria-label="Vesconte Backoffice, home">
              <span className={styles.logo}><BrandLogo decorative /></span>
              <span className={styles.symbol}><BrandSymbol decorative /></span>
              <span className={styles.product}>Backoffice</span>
              <Pending />
            </Link>
            <IconButton icon="close" label="Close navigation" className={styles.close} onClick={closeDrawer} />
          </div>
          <SidebarNav groups={groups} counts={counts} location={location} going={going} />
          <Link href={ACCOUNT_ROUTE} className={styles.account} aria-label={accountName ? `${accountName}, your account` : 'Your account'} aria-current={pathname === ACCOUNT_ROUTE ? 'page' : undefined}>
            <span className={styles.initials}>{initialsOf(accountName) ?? <Icon name="customers" size={13} />}</span>
            <span className={styles.name}>{accountName ?? 'Your account'}</span>
            <Pending going={goingTo === ACCOUNT_ROUTE} />
          </Link>
        </aside>
        {drawerOpen ? <div className={styles.scrim} aria-hidden="true" onClick={closeDrawer} /> : null}
        <div className={styles.top} inert={drawerOpen}>
          <TopBar
            pathname={pathname} location={location} now={now} environment={environment} searchLabel={searchLabel}
            onToggleSidebar={toggleSidebar} onSearch={() => setSearching(true)}
            onToggleTheme={() => chooseTheme(currentTheme() === 'dark' ? 'light' : 'dark')}
          />
        </div>
        <main id="content" tabIndex={-1} className={styles.main} inert={drawerOpen}>{children}</main>
        <div className={styles.bottom} inert={drawerOpen}>
          <StatusBar sources={sources} now={now} shortcuts={[...page.shortcuts, { keys: ['['], label: 'sidebar' }, { keys: ['Ctrl K'], label: 'search' }]} />
        </div>
        <TabBar groups={groups} counts={counts} location={location} going={going} drawerOpen={drawerOpen} drawerId={drawerId} onMore={toggleSidebar} />
      </div>
      <CommandPalette
        open={searching} onClose={() => setSearching(false)} onNavigate={openFound}
        pages={palettePages} loadIndex={loadIndex} placeholder={searchLabel}
      />
    </>
  )
}

function initialsOf(name: string | null): string | null {
  const words = name?.trim().split(/\s+/).filter(Boolean) ?? []
  if (words.length === 0) return null
  const letters = words.length === 1 ? [words[0]] : [words[0], words[words.length - 1]]
  return letters.map(word => [...word][0]).join('').toUpperCase()
}
