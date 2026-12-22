// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import ModelsPage from '@/app/(admin)/models/page'

vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => ({ refresh: () => {} }), usePathname: () => '/models', useSearchParams: () => new URLSearchParams() }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))

const PRIVATE = 'private text of a source'
const pointer = (changes: object = {}) => ({ strategy_family: 'momentum', universe: 'us_large_cap', environment: 'production', active_candidate_id: 'cand-07', activated_at: '2026-12-01T10:15:00Z', activated_by: PRIVATE, activation_reason: PRIVATE, active_pointer_json: { note: PRIVATE }, ...changes })

let answer: () => Response
let calls: string[]
beforeEach(() => {
  calls = []
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/v1/admin/me') return Response.json({ user_id: '0d3f3c1e-52f3-4a0b-8a51-1f0a6e1d9c20', permissions: ['backoffice.access'] })
    calls.push(url.pathname + url.search)
    return answer()
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const open = async (response: () => Response) => { cleanup(); answer = response; render(await ModelsPage()); return document.body.textContent ?? '' }
const pointers = (...active_pointers: unknown[]) => () => Response.json({ active_pointers })
const refuse = (status: number) => () => Response.json({ detail: PRIVATE }, { status })

test('a pointer shows its four fields and says what it does not prove', async () => {
  const text = await open(pointers(pointer(), pointer({ active_candidate_id: null, activated_at: undefined }), pointer({ universe: undefined, activated_at: PRIVATE, strategy_family: { note: PRIVATE } })))
  expect(calls).toEqual(['/v1/admin/analyst/registry/active-pointers?environment=production'])
  const cells = screen.getAllByRole('row').slice(1).map(row => [...within(row).queryAllByRole('rowheader'), ...within(row).getAllByRole('cell')].map(cell => cell.textContent))
  expect(cells).toEqual([['momentum', 'us_large_cap', 'cand-07', 'Since Dec 1, 10:15'], ['momentum', 'us_large_cap', 'Not recorded', 'Since Not recorded'], ['Not recorded', 'Not recorded', 'cand-07', 'Since Not readable']])
  expect(text).toContain('A pointer is a record. It does not prove that a model runs.')
  expect(text).not.toContain(PRIVATE)
  expect(text).not.toMatch(/healthy|normal|running|live|\bok\b/i)
})

test('no model, no permission, no route and no answer are four different things', async () => {
  expect(await open(pointers())).toContain('No model in productionThe registry has no production pointer.')
  expect(await open(refuse(403))).toContain("Models are not read hereThis account can't read the old registry.")
  expect(document.body.textContent).not.toContain('Ask the owner')
  expect(await open(refuse(404))).toContain('Models are not read hereThis backend no longer serves the old registry.')
  expect(await open(refuse(503))).toContain('Production models could not be readThe model registry did not answer or is not set up.')
  expect(document.body.textContent).not.toContain(PRIVATE)
})

test('an answer that is not of production cannot be read', async () => {
  for (const response of [pointers(pointer(), pointer({ environment: 'paper' })), pointers('text'), () => Response.json({ active_pointers: {} })]) expect(await open(response)).toContain('The answer could not be read')
})
