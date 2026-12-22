// @vitest-environment jsdom
import { startTransition, use } from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AdminLayout from '@/app/(admin)/layout'
import { useCan } from '@/components/admin/AdminPermissions'

const PERMISSIONS = ['backoffice.access', 'GET /v1/admin/ops/pipelines', 'GET /v1/admin/analyst/data-ops/rebuild-jobs']

// The readings the layout waits for, one per render of the layout.
const readings = vi.hoisted(() => ({ asked: [] as { permissions: readonly string[]; now: string }[], pending: new Map<string, Promise<void>>() }))
vi.mock('@/components/shell/ShellReadings', () => ({
  default: function Readings(props: { permissions: readonly string[]; now: string }) {
    if (!readings.asked.some(({ now }) => now === props.now)) readings.asked.push(props)
    const waiting = readings.pending.get(props.now)
    if (waiting) use(waiting)
    return null
  },
}))
vi.mock('@/components/shell/LazyShell', async () => ({ default: (await import('@/components/shell/AdminShell')).default }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))
vi.mock('@clerk/nextjs', () => ({ useUser: () => ({ user: null }) }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), usePathname: () => '/data', useRouter: () => ({ push: () => {} }) }))

beforeEach(() => {
  readings.asked = []
  readings.pending.clear()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-07-22T09:02:00Z') })
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('fetch', async () => Response.json({ user_id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', permissions: PERMISSIONS }))
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

function Page() {
  const can = useCan()
  return <p>{`Pipelines ${can('ops.pipelines')}, requests ${can('tickers.requests')}`}</p>
}

test('the layout gives the shell, its counters and the page what the permissions allow', async () => {
  render(await AdminLayout({ children: <Page /> }))
  expect(screen.getByRole('contentinfo').textContent).toMatch(/^Reading Pipelines, Jobs\[/)
  expect(screen.getByText('Pipelines true, requests false')).toBeTruthy()
  expect(readings.asked).toEqual([{ permissions: PERMISSIONS, now: '2026-07-22T09:02:00.000Z' }])
})

const never = () => { readings.pending.set(new Date().toISOString(), new Promise(() => {})) }

test('a first visit does not wait for the counters', async () => {
  never()
  render(await AdminLayout({ children: <p>Page</p> }))
  expect(screen.getByText('Page')).toBeTruthy()
})

test('a page that is read again does not wait for them either', async () => {
  const { rerender } = render(await AdminLayout({ children: <p>Old answer</p> }))
  vi.setSystemTime('2026-07-22T09:03:00Z')
  never()
  const layout = await AdminLayout({ children: <p>New answer</p> })
  // As the router does it: a transition keeps the old screen while something already shown waits.
  await act(async () => startTransition(() => rerender(layout)))
  expect(screen.getByText('New answer')).toBeTruthy()
  expect(screen.queryByText('Old answer')).toBeNull()
})
