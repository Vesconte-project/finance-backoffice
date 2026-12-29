// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { Suspense, use, useEffect, useState } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import AccessScreen from '@/components/shell/AccessScreen'
import AppShell, { type AppShellProps } from '@/components/shell/AppShell'
import { groupProblems, locate, NAVIGATION, readCount, visibleNavigation } from '@/components/shell/navigation'
import { OPERATIONS } from '@/lib/admin-api/operations'
import { LayoutData, ShellData, usePageShortcuts } from '@/components/shell/ShellContext'

const route = vi.hoisted(() => ({ pathname: '/', push: vi.fn() }))
const link = vi.hoisted(() => ({ pending: false }))
vi.mock('next/link', async original => ({ ...await original<typeof import('next/link')>(), useLinkStatus: () => ({ pending: link.pending }) }))
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname, useRouter: () => ({ push: route.push }) }))

const NOW = '2026-07-22T09:02:30Z'
const EVERYTHING = NAVIGATION.flatMap(group => group.entries.flatMap(entry => entry.opensWith))

let narrow = false
const widthListeners = new Set<() => void>()

function resize(next: boolean) {
  act(() => {
    narrow = next
    for (const listener of widthListeners) listener()
  })
}

// jsdom has no showModal. This keeps the open state only: the top layer, the backdrop and
// the inert page need a real browser.
function installDialog() {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
  HTMLDialogElement.prototype.close = function close() {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
}

beforeAll(installDialog)
beforeEach(() => {
  route.pathname = '/'
  link.pending = false
  route.push.mockClear()
  narrow = false
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() { return query.includes('1199px') && narrow },
    addEventListener: (_: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => widthListeners.delete(listener),
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  widthListeners.clear()
  document.cookie = 'vesconte_sidebar=; Max-Age=0; Path=/'
  document.cookie = 'vesconte_theme=; Max-Age=0; Path=/'
  delete document.documentElement.dataset.theme
})

function shell(props: Partial<AppShellProps> = {}) {
  return <AppShell permissions={EVERYTHING} accountName="Ana Sousa" environment="Staging" now={NOW} {...props}>{props.children ?? <p>Content</p>}</AppShell>
}

const full = () => within(document.querySelector<HTMLElement>('[data-form="full"]')!)
const rail = () => within(document.querySelector<HTMLElement>('[data-form="rail"]')!)
const tabs = () => within(screen.getByRole('navigation', { name: 'Sections' }))
const active = () => full().getAllByRole('link').filter(link => link.hasAttribute('aria-current')).map(link => `${link.textContent} ${link.getAttribute('aria-current')}`)
const status = () => screen.getByRole('contentinfo')

test('the navigation is the closed list of the plan', () => {
  expect(NAVIGATION.map(group => `${group.label}: ${group.entries.map(entry => entry.href).join(' ')}`)).toEqual([
    'Home: /',
    'Universe: /universe /universe/requests /universe/onboarding',
    'Data: /data /data/sources /data/entities /data/atlas /data/jobs',
    'Operations: /operations /operations/runs /operations/system',
    'Customers: /customers /customers/usage',
    'Access: /access/audit /access/admins /access/ai /access/private',
  ])
  expect(NAVIGATION.flatMap(group => group.entries).filter(entry => entry.opensWith.length === 0).map(entry => entry.href)).toEqual(['/'])
})

test.each([
  ['/', 'Home', null], ['/tickers/MC.PA', 'Tickers', 'MC.PA'], ['/tickers/BRK%2FB', 'Tickers', 'BRK/B'], ['/tickers/%E0%A4%A', 'Tickers', '%E0%A4%A'],
  ['/universe/requests', 'Requests', null], ['/data', 'Domains', null], ['/data/jobs/', 'Repair jobs', null],
  ['/data/jobs/0d95ea94-0000-0000-0000-00000000e3d78', 'Repair jobs', '0d95ea94…3d78'],
  ['/operations', 'Pipelines', null], ['/operations/runs', 'Runs', null], ['/operations/system', 'System', null],
  ['/customers/usage', 'Usage', null], ['/customers/acc_1', 'Accounts', 'acc_1'],
  ['/account', undefined, null], ['/data/nothing', undefined, null], ['/tickersfoo', undefined, null],
])('%s belongs to %s', (pathname, label, object) => {
  const place = locate(pathname)
  expect([place.entry?.label, place.object]).toEqual([label, object])
})

test('one entry is active, and hiding a page does not light up another', () => {
  route.pathname = '/operations/runs'
  const { rerender } = render(shell())
  expect(active()).toEqual(['Runs page'])
  rerender(shell({ permissions: ['GET /v1/admin/ops/pipelines'] }))
  expect(active()).toEqual([])
  expect(rail().getByRole('link', { name: 'Operations' }).getAttribute('aria-current')).toBe('true')
  route.pathname = '/tickers/MC.PA'
  rerender(shell({ children: <h1>LVMH</h1> }))
  expect(active()).toEqual(['Tickers true'])
})

test('a person sees only what a permission opens, and an empty group goes away', () => {
  expect(visibleNavigation([]).map(group => group.label)).toEqual(['Home'])
  render(shell({ permissions: ['GET /v1/admin/access/audit', 'GET /v1/admin/tickers/requests'] }))
  expect(full().getAllByRole('link').map(link => link.textContent)).toEqual(['Home', 'Requests', 'Audit log'])
  // The icon leads to the first page that opens.
  expect(tabs().getByRole('link', { name: 'Universe' }).getAttribute('href')).toBe('/universe/requests')
  expect(tabs().queryByRole('link', { name: 'Data' })).toBeNull()
})

test('counts have words, zero shows nothing and an unread one says so', () => {
  render(shell({ counts: {
    '/universe/requests': { waiting: 200, waitingIsMinimum: true }, '/operations': { unverified: 2, problems: 2 }, '/data/jobs': { problems: 1 },
    '/operations/runs': { problems: 0 }, '/customers': null, '/data': { problems: Number.NaN },
  } }))
  const names = full().getAllByRole('link').map(link => link.textContent)
  expect(names).toEqual(expect.arrayContaining([
    'Requests, 200+ waiting', 'Pipelines, 2 not verified, 2 problems', 'Repair jobs, 1 failed in 8 days', 'Runs', 'Accounts, count not read', 'Domains, count not read']))
  expect(tabs().getByRole('link', { name: /^Operations ?, 2 problems$/ })).toBeTruthy()
  expect(tabs().getByRole('link', { name: /^Data ?, 1 problem ?, count not read$/ })).toBeTruthy()
})

test('a number read from a cut list is a minimum, also on the icon', () => {
  render(shell({ counts: { '/data/jobs': { problems: 2, problemsIsMinimum: true } } }))
  expect(full().getByRole('link', { name: /Repair jobs/ }).textContent).toBe('Repair jobs, 2+ failed in 8 days')
  expect(rail().getByRole('link', { name: /^Data ?, 2\+ problems$/ }).querySelector('span[aria-hidden]')?.textContent).toBe('2+')
})

test('an icon shows three characters at most, and its name keeps the whole number', () => {
  render(shell({ counts: { '/data/jobs': { problems: 100, problemsIsMinimum: true }, '/operations': { problems: 120 } } }))
  for (const form of [rail(), tabs()]) {
    expect(form.getByRole('link', { name: /^Data ?, 100\+ problems$/ }).querySelector('span[aria-hidden]')?.textContent).toBe('99+')
    expect(form.getByRole('link', { name: /^Operations ?, 120 problems$/ }).querySelector('span[aria-hidden]')?.textContent).toBe('99+')
  }
})

test('a link that was followed is marked until its page arrives', () => {
  const { rerender } = render(shell())
  expect(document.querySelector('[data-pending]')).toBeNull()
  link.pending = true
  rerender(shell({ permissions: [...EVERYTHING] }))
  const unmarked = [...document.querySelectorAll('[data-form] a, [aria-label="Sections"] a')].filter(node => !node.querySelector('[data-pending]'))
  expect(unmarked).toEqual([])
  expect(readFileSync('components/shell/SidebarNav.module.css', 'utf8')).toContain(':has([data-pending])')
})

// jsdom has no layout. In a browser, without this the focus can stop behind a bar.
test('on a phone the page scrolls the focus clear of both bars', () => {
  const phone = readFileSync('components/shell/AppShell.module.css', 'utf8').split('@media (max-width: 767px)')[1]
  expect(phone).toMatch(/html:has\(\.shell\) \{\s*scroll-padding-block: var\(--bar-height\) calc\(var\(--tabbar-height\) \+ env\(safe-area-inset-bottom\)\);/)
})

test('every permission that opens a page belongs to an operation', () => {
  const known = new Set(Object.values(OPERATIONS).flatMap(operation => operation.permissions))
  expect([...new Set(EVERYTHING)].filter(name => !known.has(name))).toEqual([])
  const opened = (permission: string) => visibleNavigation([permission]).flatMap(group => group.entries.map(entry => entry.href)).slice(1)
  expect(opened('GET /v1/admin/analyst/entity-layer/tail')).toEqual(['/data/entities'])
  expect(opened('GET /v1/admin/analyst/entity-layer/summary')).toEqual([])
  expect(opened('GET /v1/admin/data-control/quality')).toEqual(['/data'])
  expect(opened('GET /v1/admin/data-control/sources')).toEqual(['/data/sources'])
  expect(opened('GET /v1/admin/ops/prefect/overview')).toEqual(['/operations/runs', '/operations/system'])
})

test('a count that is not a whole number was not read', () => {
  expect([{ waiting: -1 }, { problems: 1.5 }, { unverified: Infinity }].map(count => readCount(count))).toEqual([null, null, null])
  expect(readCount(undefined)).toBeUndefined()
  expect(groupProblems(NAVIGATION[3], { '/operations': null, '/operations/runs': { problems: 3 } })).toEqual({ problems: 3, isMinimum: false, complete: false })
})

test.each([
  ['/operations', 'Operations/Pipelines', 'Pipelines'], ['/account', 'Account', 'Account'],
  ['/', 'Home', null], ['/tickers/MC.PA', 'Universe/Tickers/MC.PA', null], ['/nothing', 'Backoffice', null], ['/filings', 'Filings', null],
])('the breadcrumb of %s', (pathname, text, heading) => {
  route.pathname = pathname
  render(shell())
  const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' })
  expect(breadcrumb.textContent).toBe(text)
  expect(within(breadcrumb).queryByRole('heading', { level: 1 })?.textContent ?? null).toBe(heading)
})

test('the server writes the whole shell, with the environment it was given', () => {
  route.pathname = '/operations'
  const html = renderToString(shell({ initialCollapsed: true, sources: [{ id: 'host', label: 'Host', state: 'read', readAt: '2026-07-22T08:58:00Z' }] }))
  expect(html).toMatch(/<h1[^>]*>Pipelines<\/h1>/)
  expect(html).toContain('data-collapsed="true"')
  expect(html).toContain('Staging')
  expect(html).toContain('08:58')
  expect(html).not.toContain('Production')
})

test('the name of a page is whole, and only the one of an object can be cut', () => {
  route.pathname = '/data/jobs'
  const { rerender } = render(shell())
  const path = () => screen.getByRole('navigation', { name: 'Breadcrumb' })
  expect(path().hasAttribute('data-object')).toBe(false)
  route.pathname = '/data/jobs/0d95ea94'
  rerender(shell({ children: <h1>Prices</h1> }))
  expect(path().hasAttribute('data-object')).toBe(true)
})

test('an environment that was not read is not known', () => {
  render(shell({ environment: null }))
  expect(within(screen.getByRole('banner')).getByText('Environment not known')).toBeTruthy()
})

test('the clock shows UTC and Lisbon and moves from the time of the server', () => {
  vi.useFakeTimers()
  vi.setSystemTime('2030-01-01T00:00:00Z')
  render(shell())
  const clock = () => screen.getByRole('banner').querySelector('time')?.textContent
  expect(clock()).toBe('Jul 22, 09:02 UTC 10:02 Lisbon')
  act(() => vi.advanceTimersByTime(30_000))
  expect(clock()).toBe('Jul 22, 09:03 UTC 10:03 Lisbon')
  act(() => vi.advanceTimersByTime(60_000))
  expect(clock()).toBe('Jul 22, 09:04 UTC 10:04 Lisbon')
})

test('a source that was not read comes first, and the page replaces what the layout read', () => {
  const layout = [
    { id: 'prefect', label: 'Prefect', state: 'read', readAt: '2026-07-22T08:00:00Z' },
    { id: 'host', label: 'Host', state: 'unavailable', readAt: '2026-07-22T08:41:00Z' },
  ] as const
  const page = [{ id: 'prefect', label: 'Prefect', state: 'read', readAt: '2026-07-22T09:01:00Z' }] as const
  const { rerender } = render(shell({ sources: layout, children: <ShellData sources={page} counts={{ '/data/jobs': { problems: 3 } }} />, counts: { '/data/jobs': { problems: 1 } } }))
  expect(status().textContent).toMatch(/^Host not readlast read 08:41Prefect 09:01/)
  expect(full().getByRole('link', { name: /Repair jobs/ }).textContent).toBe('Repair jobs, 3 failed in 8 days')
  rerender(shell({ sources: layout, counts: { '/data/jobs': { problems: 1 } } }))
  expect(status().textContent).toContain('Prefect 08:00')
  // Still the newest reading.
  expect(full().getByRole('link', { name: /Repair jobs/ }).textContent).toBe('Repair jobs, 3 failed in 8 days')
})

test('of two readings of a count the newest one shows', () => {
  const jobs = () => full().getByRole('link', { name: /Repair jobs/ }).textContent
  const layout = (problems: number) => ({ '/data/jobs': { problems } })
  const page = <ShellData counts={{ '/data/jobs': { problems: 0 }, '/operations': { problems: 1 } }} />
  const later = '2026-07-22T09:20:00Z'
  const { rerender } = render(shell({ counts: layout(1), children: page }))
  expect(jobs()).toBe('Repair jobs')
  rerender(shell({ counts: layout(1) }))
  expect(jobs()).toBe('Repair jobs')
  rerender(shell({ counts: layout(4), now: later }))
  expect(jobs()).toBe('Repair jobs, 4 failed in 8 days')
  // The layout did not read this one, so the page still has the newest.
  expect(full().getByRole('link', { name: /Pipelines/ }).textContent).toBe('Pipelines, 1 problem')
  // Both read again: the page renders after the layout.
  rerender(shell({ counts: layout(4), now: '2026-07-22T09:30:00Z', children: <ShellData counts={{ '/data/jobs': { problems: 2 } }} /> }))
  expect(jobs()).toBe('Repair jobs, 2 failed in 8 days')
})

test('the readings of the layout arrive later, and never cover a newer one of the page', () => {
  const reading = [{ id: 'pipelines', label: 'Pipelines', state: 'reading', readAt: null }, { id: 'jobs', label: 'Jobs', state: 'reading', readAt: null }] as const
  const { rerender } = render(shell({ sources: reading }))
  expect(status().textContent).toMatch(/^Reading Pipelines, Jobs\[/)
  const jobs = <ShellData counts={{ '/data/jobs': { problems: 3 } }} sources={[{ id: 'jobs', label: 'Jobs', state: 'answered', readAt: null }]} />
  rerender(shell({ sources: reading, children: jobs }))
  expect(status().textContent).toMatch(/^Reading Pipelines\[/)
  const late = { at: NOW, counts: { '/data/jobs': null, '/operations': { problems: 2 } }, sources: [
    { id: 'prefect', answer: 'pipelines', label: 'Prefect', state: 'read', readAt: '2026-07-22T08:00:00Z' }, { id: 'jobs', label: 'Jobs', state: 'unavailable', readAt: null }] } as const
  rerender(shell({ sources: reading, children: <>{jobs}<LayoutData readings={late} /></> }))
  expect(status().textContent).toMatch(/^Prefect 08:00Times in UTC/)
  expect(full().getByRole('link', { name: /Repair jobs/ }).textContent).toBe('Repair jobs, 3 failed in 8 days')
  expect(full().getByRole('link', { name: /Pipelines/ }).textContent).toBe('Pipelines, 2 problems')
  // One answer brings several sources: the one of the page replaces them all.
  const failed = [{ id: 'pipelines', label: 'Pipelines', state: 'unavailable', readAt: null }] as const
  rerender(shell({ sources: reading, children: <>{jobs}<ShellData sources={failed} /><LayoutData readings={late} /></> }))
  expect(status().textContent).toMatch(/^Pipelines not read/)
  expect(status().textContent).not.toContain('Prefect')
})

test('the bar says why each source is missing, with its code on hover', () => {
  render(shell({ sources: [
    { id: 'a', label: 'Host', state: 'partial', readAt: '2026-07-22T08:41:00Z', code: 'PARTIAL_WINDOW' }, { id: 'b', label: 'Pipelines', state: 'not_served', readAt: null },
    { id: 'c', label: 'Requests', state: 'no_permission', readAt: null }, { id: 'd', label: 'Jobs', state: 'answered', readAt: null }] }))
  expect(status().textContent).toMatch(/^Host partly read08:41Pipelines not on this backend yetRequests: no permissionTimes in UTC/)
  expect(status().querySelector('[title="PARTIAL_WINDOW"]')?.textContent).toMatch(/^Host/)
})

test('the bar has a second line only when many sources were not read', () => {
  const failed = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `s${index}`, label: `Source ${index}`, state: 'unavailable' as const, readAt: null }))
  const { rerender } = render(shell({ sources: failed(3) }))
  expect(status().hasAttribute('data-many')).toBe(false)
  rerender(shell({ sources: failed(5) }))
  expect(status().hasAttribute('data-many')).toBe(true)
  expect(status().textContent).toContain('Source 4 not read')
})

test('a source in a state outside the list was not read', () => {
  render(shell({ sources: [{ id: 'host', label: 'Host', state: 'ok' as never, readAt: null }] }))
  expect(status().textContent).toMatch(/^Host not read/)
})

test('the clock leaves nothing behind', () => {
  const listening = new Map<string, number>()
  const count = (step: number) => (type: string) => { listening.set(type, (listening.get(type) ?? 0) + step) }
  const { addEventListener, removeEventListener } = document
  vi.spyOn(document, 'addEventListener').mockImplementation((...args: unknown[]) => { count(1)(args[0] as string); (addEventListener as (...all: unknown[]) => void).apply(document, args) })
  vi.spyOn(document, 'removeEventListener').mockImplementation((...args: unknown[]) => { count(-1)(args[0] as string); (removeEventListener as (...all: unknown[]) => void).apply(document, args) })
  const { unmount } = render(shell())
  expect(listening.get('visibilitychange')).toBe(1)
  unmount()
  expect(listening.get('visibilitychange')).toBe(0)
  vi.restoreAllMocks()
})

function Filter({ onFilter }: { onFilter: () => void }) {
  usePageShortcuts([{ keys: ['/'], label: 'filter', onPress: onFilter }, { keys: ['ArrowUp', 'ArrowDown'], label: 'move' }])
  const [text, setText] = useState('')
  return <><input aria-label="Filter" value={text} onChange={event => setText(event.target.value)} /><button type="button" onClick={event => event.preventDefault()}>Row</button></>
}

test('a page announces its shortcuts, and they act only outside fields, alone and with no dialog', async () => {
  const onFilter = vi.fn()
  const { rerender } = render(shell({ children: <Filter onFilter={onFilter} /> }))
  expect(status().textContent).toBe('/filter↑↓move[sidebarCtrl Ksearch')
  const user = userEvent.setup()
  await user.keyboard('/')
  expect(onFilter).toHaveBeenCalledTimes(1)
  await user.type(screen.getByRole('textbox', { name: 'Filter' }), '/[[')
  await user.click(screen.getByRole('button', { name: 'Row' }))
  await user.keyboard('{Control>}/{/Control}{Alt>}/{/Alt}{Meta>}/{/Meta}')
  await user.keyboard('{Control>}k{/Control}')
  expect(screen.getByRole('dialog', { name: 'Search' })).toBeTruthy()
  fireEvent.keyDown(document.body, { key: '/' })
  fireEvent.keyDown(document.body, { key: '[' })
  expect(onFilter).toHaveBeenCalledTimes(1)
  expect(document.querySelector('[data-collapsed]')).toBeNull()
  await user.keyboard('{Escape}')
  rerender(shell())
  expect(status().textContent).toBe('[sidebarCtrl Ksearch')
  await user.keyboard('/')
  expect(onFilter).toHaveBeenCalledTimes(1)
})

test('[ collapses the sidebar and stores the choice, also where the key needs AltGr', () => {
  render(shell())
  const isCollapsed = () => document.querySelector('[data-collapsed]') !== null
  fireEvent.keyDown(document.body, { key: '[' })
  expect(isCollapsed()).toBe(true)
  expect(document.cookie).toContain('vesconte_sidebar=rail')
  fireEvent.keyDown(document.body, { key: '[', ctrlKey: true, altKey: true })
  expect(isCollapsed()).toBe(true)
  fireEvent.keyDown(document.body, { key: '[', ctrlKey: true, altKey: true, modifierAltGraph: true })
  expect(isCollapsed()).toBe(false)
  expect(document.cookie).toContain('vesconte_sidebar=full')
})

test('Ctrl+K works from a field, and choosing a page goes there', async () => {
  render(shell({ children: <input aria-label="Filter" /> }))
  const user = userEvent.setup()
  await user.click(screen.getByRole('textbox', { name: 'Filter' }))
  await user.keyboard('{Meta>}k{/Meta}pipel{Enter}')
  expect(route.push.mock.calls).toEqual([['/operations']])
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Filter' }))
})

test('the page chosen in the search is marked in the navigation until it arrives', async () => {
  // A transition of React lasts as long as what it suspends on, as the one of the router does.
  let arrive!: () => void
  const page = new Promise<string>(resolve => { arrive = () => resolve('System') })
  let go!: (href: string) => void
  function Page() {
    const [read, setRead] = useState<Promise<string> | null>(null)
    useEffect(() => { go = () => setRead(page) }, [])
    return <p>{read ? use(read) : 'Home'}</p>
  }
  route.push.mockImplementation((href: string) => go(href))
  render(<Suspense>{shell({ children: <Page /> })}</Suspense>)
  const marked = () => [...document.querySelectorAll('[data-pending]')].map(node => node.parentElement!.textContent)
  await userEvent.keyboard('{Control>}k{/Control}system')
  await act(async () => { fireEvent.keyDown(document.activeElement!, { key: 'Enter' }) })
  expect(marked()).toEqual(['System', 'Operations', 'Operations'])
  await act(async () => arrive())
  await vi.waitFor(() => expect(marked()).toEqual([]))
  route.push.mockReset()
})

test('below 1200 px the button opens the drawer; Esc, a click outside and a link close it', async () => {
  narrow = true
  route.pathname = '/operations'
  const { rerender } = render(shell())
  const user = userEvent.setup()
  const toggle = screen.getByRole('button', { name: 'Toggle sidebar' })
  const isOpen = () => document.querySelector('[data-drawer]') !== null
  await user.click(toggle)
  expect(isOpen()).toBe(true)
  expect(document.activeElement?.textContent).toBe('Pipelines')
  expect(document.querySelector('main')!.hasAttribute('inert')).toBe(true)
  await user.keyboard('{Escape}')
  expect([isOpen(), document.activeElement === toggle, document.querySelector('main')!.hasAttribute('inert')]).toEqual([false, true, false])
  await user.click(toggle)
  await user.click(document.querySelector('[data-drawer] > [aria-hidden="true"]')!)
  expect(isOpen()).toBe(false)
  await user.click(toggle)
  // The link that was followed is marked in the drawer, so it stays until the page arrives.
  const followed = document.querySelector('[data-form="full"] a[href="/data"]')!
  followed.addEventListener('click', event => event.preventDefault())
  await user.click(followed)
  expect(isOpen()).toBe(true)
  route.pathname = '/data'
  rerender(shell())
  expect(isOpen()).toBe(false)
  // Nor does it open again on the way back.
  route.pathname = '/operations'
  rerender(shell())
  expect(isOpen()).toBe(false)
  expect(document.cookie).not.toContain('vesconte_sidebar')
})

test('on a phone the link of the page itself closes the menu, which no route change would do', async () => {
  narrow = true
  route.pathname = '/operations'
  render(shell())
  const more = tabs().getByRole('button', { name: 'More' })
  await userEvent.click(more)
  expect(more.getAttribute('aria-expanded')).toBe('true')
  const own = full().getByRole('link', { name: /Pipelines/ })
  own.addEventListener('click', event => event.preventDefault())
  await userEvent.click(own)
  expect([more.getAttribute('aria-expanded'), document.querySelector('main')!.hasAttribute('inert')]).toEqual(['false', false])
})

test('More opens the whole navigation, and a wider window frees the page', async () => {
  narrow = true
  render(shell())
  const more = tabs().getByRole('button', { name: 'More' })
  await userEvent.click(more)
  expect(more.getAttribute('aria-expanded')).toBe('true')
  resize(false)
  expect(document.querySelector('[data-drawer], [inert]')).toBeNull()
  resize(true)
  expect(document.querySelector('[data-drawer]')).toBeNull()
})

test('More is where you are on the pages that have no place of their own in the bar', () => {
  const marked = (pathname: string) => {
    cleanup()
    route.pathname = pathname
    render(shell())
    return [...document.querySelectorAll('[aria-label="Sections"] [aria-current]')].map(node => `${node.textContent} ${node.getAttribute('aria-current')}`)
  }
  for (const pathname of ['/access/audit', '/customers/1']) expect(marked(pathname)).toEqual(['More true'])
  expect(marked('/operations')).toEqual(['Operations page'])
  expect(marked('/account')).toEqual([])
})

test('the account is a link and nothing in the shell signs out', () => {
  render(shell())
  expect(screen.getByRole('link', { name: 'Ana Sousa, your account' }).getAttribute('href')).toBe('/account')
  expect(document.body.textContent).not.toMatch(/sign out/i)
  cleanup()
  render(shell({ accountName: null }))
  expect(screen.getByRole('link', { name: 'Your account' })).toBeTruthy()
})

test('the theme button changes and stores the theme', async () => {
  render(shell())
  await userEvent.click(screen.getByRole('button', { name: 'Switch theme' }))
  expect([document.documentElement.dataset.theme, document.cookie.includes('vesconte_theme=dark')]).toEqual(['dark', true])
})

test('the first thing reached is the way to the content', async () => {
  render(shell())
  await userEvent.tab()
  expect(document.activeElement?.textContent).toBe('Skip to content')
  expect(document.querySelector(document.activeElement!.getAttribute('href')!)?.tagName).toBe('MAIN')
})

test.each([
  ['signed-out', 'Administrative access required', 'Sign in with an authorized administrative account.'],
  ['denied', 'Administrative access required', 'This account does not have permission to use the backoffice.'],
  ['unavailable', 'Administrative access is temporarily unavailable', 'Your access could not be verified. Try again later.'],
] as const)('the %s screen', (situation, title, sentence) => {
  render(<AccessScreen situation={situation} action={<button type="button">Act</button>} />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title)
  expect(screen.getByText(sentence)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Act' })).toBeTruthy()
  expect(screen.queryByRole('link')).toBeNull()
})

test('the shell asks neither Clerk nor the backend', () => {
  const files = ['AppShell.tsx', 'ShellContext.tsx', 'SidebarNav.tsx', 'TopBar.tsx', 'StatusBar.tsx', 'AccessScreen.tsx', 'navigation.ts', 'useClock.ts']
  const sources = files.map(file => readFileSync(`components/shell/${file}`, 'utf8'))
  const imports = sources.flatMap(source => [...source.matchAll(/from '([^']+)'/g)].map(match => match[1]))
  expect(imports.filter(name => !/^(?:react|next\/(?:link|navigation)|\.\/[\w.]+|@\/components\/(?:ui|brand)\/\w+|@\/lib\/ui\/\w+)$/.test(name))).toEqual([])
  expect(sources.filter(source => /\bfetch\(/.test(source))).toEqual([])
})
