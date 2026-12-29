import { join } from 'node:path'
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { ReadState } from '@/lib/ops/read'
import { waitsOf } from '@/lib/ui/unread'

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => ({}), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
beforeEach(() => {
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('fetch', async (url: URL | string) => new URL(url).pathname === '/v1/admin/me'
    ? Response.json({ user_id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', permissions: ['backoffice.access'] })
    : Response.json({ detail: 'x' }, { status: 429, headers: { 'Retry-After': '30' } }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const ID = '6ab3311b-fe7c-42d9-a098-e661558a14c2'
// These read a list only when they are asked to.
const ASKED: Record<string, object> = { 'universe/onboarding': { q: 'a' } }
const load = async (page: string) => {
  const { default: Page } = await import(/* @vite-ignore */ join(process.cwd(), 'app/(admin)', page, 'page.tsx')) as { default: (props: object) => Promise<ReactNode> }
  return Page({ params: Promise.resolve({ id: ID, symbol: 'AAA' }), searchParams: Promise.resolve(ASKED[page] ?? {}) })
}
type Waiting = ReactElement<{ readings: readonly (ReadState<unknown> | Promise<ReadState<unknown>>)[] }>
const waiting = (node: ReactNode): Waiting[] => Children.toArray(node).flatMap(child => {
  if (!isValidElement<{ children?: ReactNode }>(child)) return []
  return typeof child.type === 'function' && /^WaitAndRead(?:Later)?$/.test(child.type.name) ? [child as Waiting] : waiting(child.props.children)
})

// The account page has its own test: there it is inside another component.
test.each(['(home)', 'operations/(pipelines)', 'operations/runs', 'operations/system', 'data/(domains)', 'data/sources', 'data/entities', 'data/atlas', 'data/jobs/(list)', 'data/jobs/[id]', 'customers/(list)', 'customers/usage', 'access/audit', 'access/admins', 'access/ai', 'universe', 'universe/requests', 'universe/onboarding'])(
  '%s reads again by itself after too many requests', async page => {
    const found = waiting(await load(page))
    expect(found).toHaveLength(1)
    const waits = waitsOf(await Promise.all(found[0].props.readings))
    expect(waits.length).toBeGreaterThan(0)
    expect(new Set(waits)).toEqual(new Set([30]))
  }, 30_000)

test.each(['customers/[id]', 'tickers/[symbol]'])('%s is not read again by itself, because each reading is recorded', async page => {
  expect(waiting(await load(page))).toEqual([])
}, 30_000)
