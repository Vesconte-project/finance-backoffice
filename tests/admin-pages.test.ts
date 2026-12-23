import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, test, vi } from 'vitest'
import { AdminApiError } from '../lib/admin-api/upstream'

const PAGES = readdirSync('app/(admin)', { recursive: true, encoding: 'utf8' }).filter(file => /(?:^|\/)page\.tsx$/.test(file)).sort()
const load = (file: string) => import(/* @vite-ignore */ join(process.cwd(), 'app/(admin)', file)) as Promise<{ default: (props: object) => unknown }>

afterEach(() => { vi.doUnmock('@/lib/admin-auth'); vi.unstubAllGlobals() })

test('the administrative pages are found', () => { assert.ok(PAGES.includes('(home)/page.tsx') && PAGES.length > 10) })

// The layout is not a boundary: Next.js may answer with the segment of the page alone.
// The first case of a file compiles the whole page, which takes longer on a busy machine.
test.each(PAGES)('%s refuses by itself who is not an administrator', async file => {
  let requests = 0
  vi.resetModules()
  vi.doMock('@/lib/admin-auth', () => ({ requireAdminUser: async () => { throw new AdminApiError(403) } }))
  vi.stubGlobal('fetch', async () => { requests++; return Response.json({}) })
  const { default: Page } = await load(file)
  await assert.rejects(async () => Page({ params: Promise.resolve({}), searchParams: Promise.resolve({}) }), error => (error as AdminApiError).status === 403)
  assert.equal(requests, 0)
}, 30_000)
