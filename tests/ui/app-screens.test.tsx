// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import OldPagesLayout from '@/app/(admin)/(old)/layout'
import PageError from '@/app/(admin)/error'
import PageNotFound from '@/app/(admin)/not-found'
import RootError from '@/app/error'
import RootNotFound from '@/app/not-found'
import SignInPage from '@/app/sign-in/[[...sign-in]]/page'
import AdminShell, { loadTickers } from '@/components/shell/AdminShell'
import nextConfig from '@/next.config'
import { environmentName } from '@/lib/ui/environment'

let user: { fullName: string | null } | null = null
vi.mock('@clerk/nextjs', () => ({ useUser: () => ({ user }), SignIn: () => <form aria-label="Clerk sign in" /> }))
vi.mock('next/navigation', () => ({ usePathname: () => '/data', useRouter: () => ({ push: () => {} }) }))
afterEach(() => { cleanup(); vi.unstubAllGlobals(); user = null })

test('an error is neutral about its cause and asks the server again', () => {
  for (const Page of [RootError, PageError]) {
    const retry = vi.fn()
    const { container, unmount } = render(<Page retry={retry} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('This page could not be shown')
    expect(container.textContent).not.toMatch(/access|sign|backend|account/i)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledOnce()
    unmount()
  }
})

test('outside the shell a screen brings its own main and brand, inside it does not', () => {
  for (const [page, count] of [[<RootError key="a" retry={() => {}} />, 1], [<RootNotFound key="b" />, 1], [<PageError key="c" retry={() => {}} />, 0], [<PageNotFound key="d" />, 0]] as const) {
    const { unmount } = render(page)
    expect(screen.queryAllByRole('main')).toHaveLength(count)
    expect(screen.queryAllByRole('img', { name: 'Vesconte' })).toHaveLength(count)
    unmount()
  }
})

test('the entry has the brand, one title and the form of Clerk, and names no page', () => {
  render(<SignInPage />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Vesconte backoffice')
  expect(screen.getByRole('form', { name: 'Clerk sign in' })).toBeTruthy()
  expect(screen.queryAllByRole('link')).toEqual([])
})

test('the old pages stay light inside the new shell', () => {
  render(<OldPagesLayout><p>Old page</p></OldPagesLayout>)
  expect(screen.getByText('Old page').closest('.old-pages')?.getAttribute('data-theme')).toBe('light')
})

// `1fr` is as wide as the table inside, and took the buttons off the screen.
test('no width makes the frontier page as wide as its table', () => {
  const sheet = readFileSync('app/(admin)/(old)/old.css', 'utf8')
  const rules = [...sheet.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, selector]) => selector.includes('.relationship-map-frontier-grid'))
  expect(rules.flatMap(([, , body]) => body.match(/grid-template-columns: .*;/g) ?? [])).toEqual(['grid-template-columns: minmax(0, 1fr);'])
})

test('the name comes from the Clerk session, and without it nobody is invented', () => {
  const shell = () => <AdminShell permissions={[]} environment={null} now="2026-07-22T09:02:00Z">page</AdminShell>
  const { rerender } = render(shell())
  expect(screen.getByRole('link', { name: 'Your account' })).toBeTruthy()
  user = { fullName: 'Ana Fixture' }
  rerender(shell())
  expect(screen.getByRole('link', { name: 'Ana Fixture, your account' })).toBeTruthy()
})

test('the search gets every ticker of the index, and fails when the index cannot be read', async () => {
  const item = { name: null, exchange: null, exchangeMic: null, currency: null, hasSignals: false }
  const answer = (items: unknown) => vi.stubGlobal('fetch', async () => Response.json({ generatedAt: '2026-07-22T09:00:00Z', version: '1', items }))
  answer([{ ...item, symbol: '^GSPC' }, { ...item, symbol: 'MC.PA', name: 'LVMH' }])
  expect(await loadTickers()).toEqual([
    { type: 'Ticker', name: '^GSPC', identifier: '^GSPC', href: '/tickers/%5EGSPC' }, { type: 'Ticker', name: 'LVMH', identifier: 'MC.PA', href: '/tickers/MC.PA' }])
  answer(null)
  await expect(loadTickers()).rejects.toThrow()
})

test('the search of the shell finds a ticker', async () => {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
  HTMLDialogElement.prototype.close = function close() { this.open = false }
  vi.stubGlobal('fetch', async () => Response.json({ generatedAt: '2026-07-22T09:00:00Z', version: '1', items: [{ symbol: 'MC.PA', name: 'LVMH', exchange: null, exchangeMic: null, currency: null, hasSignals: false }] }))
  render(<AdminShell permissions={[]} environment={null} now="2026-07-22T09:02:00Z">page</AdminShell>)
  fireEvent.click(screen.getByRole('button', { name: 'Search' }))
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'lvmh' } })
  expect((await screen.findByRole('option', { name: /LVMH/ })).textContent).toContain('MC.PA')
})

test('an environment that nobody configured is not known', () => {
  expect(['production', 'preview', 'development'].map(environmentName)).toEqual(['Production', 'Preview', 'Development'])
  expect([environmentName(''), environmentName('staging')]).toEqual([null, null])
})

test('no old address is redirected', () => { expect(nextConfig.redirects).toBeUndefined() })
