// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import TickersPage from '@/app/(admin)/universe/page'
import RequestsPage from '@/app/(admin)/universe/requests/page'
import ReadAgain from '@/components/ui/ReadAgain'
import ReadWhenOpen from '@/components/universe/ReadWhenOpen'
import TickerIdentity from '@/components/universe/TickerIdentity'
import type { Params } from '@/lib/universe/address'

// Synthetic answers of the backend.
type Row = Record<string, unknown>
const PRIVATE = 'private-text-never-echo'
const domain = (state: string, coverageClass: string, overrides: Row = {}): Row =>
  ({ state, coverageClass, recordCount: state === 'healthy' ? 12 : 0, latestKnownAt: state === 'healthy' ? '2026-12-18' : null, latestIngestedAt: null, sources: [], ...overrides })
const tracked = (symbol: string, states: Partial<Record<'financialStatements' | 'marketMetrics' | 'earningsEvents' | 'corporateActions' | 'filings', string>> = {}): Row => ({
  symbol, readinessState: 'ready', coreStatus: 'healthy',
  domains: {
    financialStatements: domain(states.financialStatements ?? 'healthy', 'required'), marketMetrics: domain(states.marketMetrics ?? 'healthy', 'required'), earningsEvents: domain(states.earningsEvents ?? 'healthy', 'required'),
    corporateActions: domain(states.corporateActions ?? 'not_observed', 'observational'), filings: domain(states.filings ?? 'not_observed', 'observational'),
  },
})
const coverage = (rows: Row[], overrides: Row = {}): Row => ({
  available: true, reason: null, total: rows.length, summary: { trackedTickers: rows.length, coreHealthy: 0, coreMissing: 0, coreUnavailable: 0, unavailableDomains: [] }, rows, ...overrides })
const indexed = (symbol: string, overrides: Row = {}): Row => ({ id: symbol, kind: 'company', name: `${symbol} Holdings`, exchange: 'NASDAQ', exchangeMic: 'XNAS', hasSignals: false, ...overrides })
const index = (items: Row[]): Row => ({ generatedAt: '2026-12-22T09:00:00Z', version: 'v', items })
const requested = (symbol: string, overrides: Row = {}): Row => ({
  registry_key: `${symbol}|us|NASDAQ`, input_symbol: symbol, normalized_symbol: symbol, exchange: 'NASDAQ', exchange_mic: 'XNAS', currency: 'USD', region: 'us', instrument_type: 'equity',
  status: 'pending_validation', validation_status: 'pending_validation', promotion_status: 'validation_only', validation_reason: 'pending_validation', last_validated_at: null, updated_at: '2026-12-22T08:00:00Z',
  suspension_reason: null, suspended_at: null, review_by: null, validation_flow_run_id: null, backfill_flow_run_id: null, onboarding_flow_run_id: null, review_overdue: null, ...overrides })
const requests = (items: Row[], overrides: Row = {}): Row => ({ items, next_cursor: null, evaluated_at: '2026-12-22T09:00:00Z', ...overrides })
const overview = (recentRuns: Row[] = []): Row => ({ uiUrl: null, generatedAt: '2026-12-22T09:00:00Z', workPools: [], scheduledRuns: [], recentRuns, recentFailures: [], errors: [], deployments: [] })

const BACKEND = 'https://backend.fixture.invalid'
const REVIEWS = { status: 'suspended', review: 'overdue' }
type Answer = () => Response
const replace = vi.fn(), refresh = vi.fn()
const router = { replace, refresh }
let answers: Record<string, Answer>
let calls: string[]
let admitted: boolean

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture', getToken: async () => 'fixture' }) }))
vi.mock('next/navigation', async original => ({
  ...await original<typeof import('next/navigation')>(),
  redirect: (href: string) => { throw new Error(`redirect ${href}`) },
  useRouter: () => router, usePathname: () => '/universe', useSearchParams: () => new URLSearchParams(),
}))

const json = (payload: unknown, status = 200): Answer => () => Response.json(payload, { status })
const COVERAGE = '/v1/admin/data-control/coverage', INDEX = '/v1/instruments/index', REQUESTS = '/v1/admin/tickers/requests'

beforeEach(() => {
  calls = []; admitted = true; replace.mockClear()
  answers = { [COVERAGE]: json(coverage([tracked('AAA', { marketMetrics: 'missing' }), tracked('BBB')])), [INDEX]: json(index([indexed('AAA'), indexed('BBB')])), [REQUESTS]: json(requests([requested('ARM')])), '/v1/admin/prefect/overview': json(overview()) }
  vi.stubEnv('BACKEND_BASE_URL', BACKEND)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal('fetch', async (url: URL | string) => {
    const { pathname, search } = new URL(url, BACKEND)
    if (pathname === '/v1/admin/me') return admitted ? Response.json({ user_id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', permissions: ['backoffice.access'] }) : new Response(null, { status: 403 })
    calls.push(pathname + search)
    return (answers[pathname] ?? json({ detail: 'Not Found' }, 404))()
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const html = async (page: typeof TickersPage, params: Params = {}) => renderToStaticMarkup(await page({ searchParams: Promise.resolve(params) }))
const text = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')
const tickers = async (params?: Params) => text(await html(TickersPage, params)), list = async (params?: Params) => text(await html(RequestsPage, params))

test('the list reads the coverage and the index, and nothing of one ticker', async () => {
  const shown = await tickers()
  expect(shown).toContain('1 of 2')
  expect(shown).toContain('AAA Holdings')
  expect(shown).not.toMatch(/\bActive\b/)
  expect(calls.sort()).toEqual([`${COVERAGE}?limit=1000`, INDEX])
})

test('the state in the registry is apart from the name, which is the only one that is cut', async () => {
  answers[INDEX] = json(index([indexed('AAA', { lifecycle_state: 'suspended' }), indexed('BBB', { name: null, lifecycle_state: 'pending_validation' })]))
  render(await TickersPage({ searchParams: Promise.resolve({}) }))
  for (const [name, state] of [['AAA Holdings', 'Suspended'], ['Not recorded', 'Pending validation']]) {
    const shown = screen.getByText(state)
    expect(shown.previousElementSibling?.textContent).toBe(name)
    expect(shown.closest('[class*="name"]')).toBeNull()
  }
})

test('an answer that is not available is not an empty list', async () => {
  answers[COVERAGE] = json(coverage([], { available: false, reason: PRIVATE }))
  const shown = await tickers()
  expect(shown).toContain('Tickers could not be read')
  expect(shown).not.toContain('No tracked tickers')
  expect(shown).not.toContain('of 0')
  expect(shown).not.toContain(PRIVATE)
  answers[COVERAGE] = json(coverage([]))
  expect(await tickers()).toContain('No tracked tickers')
})

test('each failure of the coverage has its own words', async () => {
  for (const [answer, words] of [
    [json({ detail: PRIVATE }, 403), 'GET /v1/admin/data-control/coverage'], [json({ detail: 'Not Found' }, 404), 'Not on this backend yet'],
    [json({ detail: PRIVATE }, 503), 'Tickers could not be read'], [json({ rows: PRIVATE }), 'The answer could not be read'],
  ] as const) {
    answers[COVERAGE] = answer
    const shown = await tickers()
    expect(shown).toContain(words)
    expect(shown).not.toContain(PRIVATE)
  }
})

test('without the index the names are not known', async () => {
  answers[INDEX] = json({ detail: PRIVATE }, 503)
  const shown = await tickers()
  expect(shown).toContain('Search works by symbol only.')
  expect(shown).toContain('Not known')
})

test('more tickers than one reading brings are searched and paged by the backend', async () => {
  answers[COVERAGE] = json(coverage([tracked('AAA')], { total: 1001 }))
  const shown = await tickers({ q: 'AA', offset: '25' })
  expect(shown).toContain('Only the first 1,000 tickers were read.')
  expect(shown).not.toContain('With gaps')
  expect(calls).toContain(`${COVERAGE}?search=AA&limit=25&offset=25`)
})

test('nothing found is not certain when the domain was not read', async () => {
  answers[COVERAGE] = json(coverage([tracked('AAA', { earningsEvents: 'unavailable' })]))
  const shown = await tickers({ missing: 'earnings' })
  expect(shown).toContain('No match is known')
  expect(shown).not.toContain('No tickers match')
})

test('the reason of a request is one of the known codes or is only not recognised', async () => {
  answers[REQUESTS] = json(requests([requested('ARM', { validation_reason: PRIVATE }), requested('RHM', { validation_reason: `market_failed:market_daily_error:${PRIVATE}` })]))
  const markup = await html(RequestsPage)
  expect(markup).not.toContain(PRIVATE)
  expect(text(markup)).toContain('Not recognised')
  // Whole, and with a place to break after each part, so that two long codes do not end up looking the same.
  expect(markup).toContain('market_<wbr/>failed:<wbr/>market_<wbr/>daily_<wbr/>error')
})

test('a backend that does not judge the reviews does not pass for one that does', async () => {
  const old = requested('EPSA', { status: 'suspended', suspension_reason: 'provider_unavailable', suspended_at: '2026-12-01T00:00:00Z', review_by: '2027-01-01T00:00:00Z' })
  delete old.review_overdue
  answers[REQUESTS] = json({ items: [old], next_cursor: null })
  const shown = await list({ ...REVIEWS, review: '1' })
  expect(shown).toContain('The Review overdue filter is not on this backend yet.')
  answers[REQUESTS] = json({ items: [], next_cursor: null })
  expect(await list({ ...REVIEWS, review: '1' })).not.toContain('No overdue reviews')
  answers[REQUESTS] = json(requests([]))
  expect(await list({ ...REVIEWS, review: '1' })).toContain('No overdue reviews')
})

test('an entry without a symbol shows the one that was asked for', async () => {
  answers[REQUESTS] = json(requests([requested('ANET', { normalized_symbol: null })]))
  expect(await list()).toContain('ANET Symbol not recorded')
  // The phone does not have the column of the symbol that was asked for.
  render(await RequestsPage({ searchParams: Promise.resolve({}) }))
  const [phone, wide] = ['onPhone', 'offPhone'].map(name => screen.getByRole('rowheader').querySelector(`[class*="${name}"]`)?.textContent)
  expect([phone, wide]).toEqual(['ANET Symbol not recorded', 'Not recorded'])
})

test('a name that every object has is not a parameter', async () => {
  for (const name of ['constructor', 'toString', '__proto__']) {
    const params = JSON.parse(`{"${name}":"1"}`) as Params
    await expect(html(TickersPage, params)).rejects.toThrow('redirect /universe')
    await expect(html(RequestsPage, params)).rejects.toThrow('redirect /universe/requests')
  }
})

test('a search that is too long is not made, and an old page link says so', async () => {
  expect(await list({ q: 'A'.repeat(33) })).toContain('Use up to 32 characters.')
  expect(calls).toEqual([])
  answers[REQUESTS] = json({ detail: 'Invalid cursor' }, 422)
  expect(await list({ cursor: 'old' })).toContain('This page link no longer works')
})

test('the addresses of the other pages lead to the ones of these lists', async () => {
  await expect(html(TickersPage, { view: 'gaps' })).rejects.toThrow('redirect /universe?show=gaps')
  await expect(html(RequestsPage, REVIEWS)).rejects.toThrow('redirect /universe/requests?status=suspended&review=1')
})

test('a followed request is read after its runs, and a registry that fails proves nothing', async () => {
  const [follow, runs] = ['ARM|us|NASDAQ', '/v1/admin/prefect/overview']
  render(await RequestsPage({ searchParams: Promise.resolve({ follow }) }))
  expect(screen.getByText('ARM is still pending.')).toBeTruthy()
  expect(calls.indexOf(runs)).toBeLessThan(calls.findIndex(call => call.includes('q=ARM')))
  cleanup()
  answers[REQUESTS] = json({ detail: PRIVATE }, 503)
  render(await RequestsPage({ searchParams: Promise.resolve({ follow }) }))
  expect(screen.queryByText(/still pending|was rejected/)).toBeNull()
  expect(document.body.textContent).toContain('Not verified')
})

// The parts of a page that arrive after it.
async function streamed(params: Params) {
  const { renderToReadableStream } = await import('react-dom/server.edge')
  const stream = await renderToReadableStream(await TickersPage({ searchParams: Promise.resolve(params) }))
  await stream.allReady
  return text(await new Response(stream).text())
}
const entity = '/v1/admin/entities/resolve'

test('the registry and the entity are read only for the open row', async () => {
  answers[REQUESTS] = json(requests([requested('AAA', { status: 'active', validation_reason: PRIVATE }), requested('AAAB')]))
  answers[entity] = json({ available: true, resolved: true, entity: { entityId: 'e-1', notes: PRIVATE } })
  const shown = await streamed({ selected: 'AAA' })
  expect(shown).toMatch(/Registry Active Entity id e-1/)
  expect(shown).not.toContain(PRIVATE)
  const one = calls.filter(call => !call.startsWith(COVERAGE) && call !== INDEX).sort()
  expect(one).toHaveLength(2)
  expect(one[0]).toBe(`${entity}?symbol=AAA`)
  expect(one[1]).toContain('q=AAA')
})

test('a row that is closed reads nothing, even when the server makes its panel', async () => {
  const { renderToReadableStream } = await import('react-dom/server.edge')
  const shown = async (open: boolean) => {
    const stream = await renderToReadableStream(<TickerIdentity symbol="AAA" readiness="Ready" open={open} />)
    await stream.allReady
    return text(await new Response(stream).text())
  }
  expect(await shown(false)).toMatch(/Registry Reading Entity id Reading/)
  expect(calls).toEqual([])
  await shown(true)
  expect(calls).toHaveLength(2)
})

test('the open row tells what is not there from what was not read', async () => {
  answers[REQUESTS] = json(requests([requested('AAAB')]))
  answers[entity] = json({ available: true, resolved: false, entity: null })
  expect(await streamed({ selected: 'AAA' })).toMatch(/Registry Not registered Entity id Not recorded/)
  answers[REQUESTS] = json(requests([requested('AAAB')], { next_cursor: 'more' }))
  answers[entity] = json({ available: false, reason: PRIVATE })
  expect(await streamed({ selected: 'AAA' })).toMatch(/Registry Not known Entity id Not read/)
  answers[REQUESTS] = json({ detail: PRIVATE }, 403)
  expect(await streamed({ selected: 'AAA' })).toContain('Registry No permission GET /v1/admin/tickers/requests')
})

test('a row that opens in the browser asks for its page once, and not when it is passed over', async () => {
  vi.useFakeTimers()
  window.history.replaceState(null, '', '/universe?q=a')
  const passed = render(<ReadWhenOpen symbol="AAA" />)
  vi.advanceTimersByTime(200)
  passed.unmount()
  render(<ReadWhenOpen symbol="BBB" />)
  vi.advanceTimersByTime(1000)
  vi.useRealTimers()
  expect(replace.mock.calls).toEqual([['/universe?q=a&selected=BBB', { scroll: false }]])
})

test('a list that has to wait has its button off until the wait ends', async () => {
  answers[COVERAGE] = () => Response.json({ detail: PRIVATE }, { status: 429, headers: { 'Retry-After': '30' } })
  vi.useFakeTimers()
  refresh.mockReset()
  render(await TickersPage({ searchParams: Promise.resolve({}) }))
  const button = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Try again' })
  expect(screen.getByText('Wait 30 seconds')).toBeTruthy()
  expect(button().disabled).toBe(true)
  act(() => vi.advanceTimersByTime(30_000))
  expect(screen.getByText('You can try again')).toBeTruthy()
  expect(refresh).toHaveBeenCalledTimes(1)
  vi.useRealTimers()
})

test('who is not admitted reads nothing', async () => {
  admitted = false
  for (const page of [TickersPage, RequestsPage]) await expect(html(page)).rejects.toThrow()
  expect(calls).toEqual([])
})

test('an answer that is dropped because a row opened is asked for again', async () => {
  window.history.replaceState(null, '', '/universe/requests')
  let arrive = () => {}
  refresh.mockReset().mockImplementation(() => new Promise<void>(resolve => { arrive = resolve }))
  render(<ReadAgain />)
  screen.getByRole('button').click()
  await screen.findByText('Reading')
  await new Promise(resolve => setTimeout(resolve, 400))
  expect(refresh).toHaveBeenCalledTimes(1)
  window.history.replaceState(null, '', '/universe/requests?selected=x')
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(2))
  await new Promise(resolve => setTimeout(resolve, 400))
  expect(refresh).toHaveBeenCalledTimes(2)
  arrive()
})
