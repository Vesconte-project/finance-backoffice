// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cloneElement, type ReactElement, type ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import YourAccountPage from '@/app/(admin)/account/page'
import AccountPage from '@/components/account/AccountPage'

const ME = '0d3f3c1e-52f3-4a0b-8a51-1f0a6e1d9c20', OTHER = '7be1920a-0b1d-4e6f-9a54-6c1d2e3f4a5b'
const router = vi.hoisted(() => ({ refresh: vi.fn() }))
const session = vi.hoisted(() => ({ fullName: 'Fixture Person' as string | null, theme: undefined as string | undefined }))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => router }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => session.theme === undefined ? undefined : { value: session.theme } }) }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))
vi.mock('@clerk/nextjs', () => ({ useUser: () => ({ user: { fullName: session.fullName } }), SignOutButton: ({ children, redirectUrl }: { children: ReactNode; redirectUrl: string }) => <div data-redirect={redirectUrl}>{children}</div> }))

const grant = (id: string, changes: object = {}) => ({ id, user_id: ME, user_status: 'active', role_key: 'founder-admin', state: 'active', effective: true, valid_from: '2026-12-01T10:00:00Z', valid_until: '2027-01-17T10:39:00Z', revoked_at: null, ...changes })
const roles = (grants: object[], changes: object = {}) => () => Response.json({ evaluated_at: '2026-12-22T09:01:00Z', policy_version: 'v2', roles: [], grants, roles_truncated: false, grants_truncated: false, ...changes })

let answer: () => Response
let calls: string[]
beforeEach(() => {
  calls = []; session.fullName = 'Fixture Person'; session.theme = undefined
  delete document.documentElement.dataset.theme
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('fetch', async (url: URL) => {
    calls.push(url.pathname)
    return url.pathname === '/v1/admin/me' ? Response.json({ user_id: ME, permissions: ['backoffice.access', 'GET /v1/admin/me'] }) : answer()
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); delete document.documentElement.dataset.theme })

/** The page with its late part already read, as the server sends it, with what React uses to keep or replace it. */
async function served() {
  const page = await YourAccountPage() as ReactElement<Parameters<typeof AccountPage>[0]>
  const waiting = page.props.children as ReactElement<{ children: ReactElement }>, late = waiting.props.children
  const part = await (late.type as (props: unknown) => Promise<ReactNode>)(late.props)
  return <AccountPage {...page.props}>{cloneElement(waiting, {}, part as ReactElement)}</AccountPage>
}

async function open(response: () => Response) {
  cleanup()
  answer = response
  render(await served())
  return document.body.textContent ?? ''
}

test('the page says who, which role and until when, with one line for each grant', async () => {
  const text = await open(roles([grant('1'), grant('2', { role_key: 'data-viewer', valid_until: '2027-06-01T10:00:00Z' }), grant('3', { user_id: OTHER, role_key: 'of-another' }), grant('4', { role_key: 'ended', state: 'expired', effective: false }), grant('5', { role_key: 'ignored', effective: false })]))
  for (const words of ['Fixture Person', ME, 'founder-admin', 'data-viewer', 'Jan 17, 2027', 'in 26 d']) expect(text).toContain(words)
  expect(text).not.toMatch(/of-another|ended|ignored/)
  // Only the one that ends in under 30 days stands out.
  expect([...document.querySelectorAll('strong')].map(node => node.textContent)).toEqual([expect.stringContaining('Jan 17, 2027')])
  expect(calls.filter(path => path === '/v1/admin/me').length).toBe(1)
})

test('access without an end says so, and does not stand out', async () => {
  const text = await open(roles([grant('1', { valid_until: '9999-12-31T00:00:00+00:00' }), grant('2', { role_key: 'data-viewer', valid_until: '2027-06-01T10:00:00Z' })]))
  expect(text).toContain('Access ends 1No end date')
  expect(text).toContain('Access ends 2Jun 1, 2027, 10:00 UTC, in 161 d')
  expect(text).not.toContain('9999')
  expect(document.querySelectorAll('strong')).toHaveLength(0)
})

test('a failure of the roles leaves the permissions and the way out', async () => {
  for (const [status, words] of [[403, 'You can’t read Roles and access. GET /v1/admin/access/roles'], [404, 'Not on this backend yet'], [503, 'Roles and access could not be read.'], [429, 'Roles and access could not be read. Wait a minute.']] as const) {
    const text = await open(() => Response.json({ detail: 'private text' }, { status }))
    expect(text).toContain(words)
    expect(text).toContain('GET /v1/admin/mebackoffice.access')
    expect(text).not.toContain('private text')
    expect(screen.getAllByRole('button', { name: 'Sign out' })).toHaveLength(1)
  }
  expect(await open(roles([]))).toContain('Not known')
  expect(await open(roles([grant('1')], { grants_truncated: true }))).toContain('one of yours may be missing')
  // The active ones come first: these are all of them.
  expect(await open(roles([grant('1'), grant('2', { state: 'expired', effective: false })], { grants_truncated: true }))).not.toContain('may be missing')
})

test('a limit of requests is waited for once, and then only a click reads again', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date('2026-12-22T09:02:00Z') })
  try {
    router.refresh.mockClear()
    answer = () => Response.json({}, { status: 429, headers: { 'Retry-After': '60' } })
    const { rerender } = render(await served())
    for (let reading = 0; reading < 3; reading++) {
      await act(async () => { vi.advanceTimersByTime(61_000) })
      expect(router.refresh).toHaveBeenCalledTimes(1)
      expect(document.body.textContent).toContain('Roles and access could not be read. You can try again.')
      const next = await served()
      await act(async () => { rerender(next) })
      expect(document.body.textContent).toContain('Roles and access could not be read. Wait 60 seconds.')
    }
    await act(async () => { vi.advanceTimersByTime(61_000) })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(router.refresh).toHaveBeenCalledTimes(2)
  } finally { vi.useRealTimers() }
})

test('the way out goes to the start, and a missing name is said', async () => {
  session.fullName = null
  expect(await open(roles([]))).toContain('NameNot recorded')
  expect(screen.getByRole('button', { name: 'Sign out' }).closest('[data-redirect]')?.getAttribute('data-redirect')).toBe('/')
})

test('the theme follows the choice made here and in the top bar', async () => {
  session.theme = 'purple'
  await open(roles([]))
  const chosen = () => screen.getByRole('radio', { checked: true }).textContent
  expect(chosen()).toBe('System')
  fireEvent.click(screen.getByRole('radio', { name: 'Dark' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  await act(async () => { document.documentElement.dataset.theme = 'light'; await Promise.resolve() })
  expect(chosen()).toBe('Light')
  fireEvent.click(screen.getByRole('radio', { name: 'System' }))
  expect(document.documentElement.dataset.theme).toBeUndefined()
})

test('Sign out exists only here and on the screen of a refusal', () => {
  const files = ['app', 'components'].flatMap(folder => readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(name => name.endsWith('.tsx')).map(name => join(folder, name)))
  expect(files.filter(file => readFileSync(file, 'utf8').includes('<SignOutButton')).sort()).toEqual(['components/account/AccountControls.tsx', 'components/shell/AccessAction.tsx'])
})
