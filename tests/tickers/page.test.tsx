// @vitest-environment jsdom
import { TextEncoder } from 'node:util'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import TickerPage from '@/app/(admin)/tickers/[symbol]/page'
import DateFilter from '@/components/tickers/DateFilter'
import type { Params } from '@/lib/universe/address'

// Synthetic answers of the backend.
type Row = Record<string, unknown>
const PRIVATE = 'private-text-never-echo'
const BACKEND = 'https://backend.fixture.invalid'
type Answer = () => Response
let answers: Record<string, Answer>
let calls: string[]
let permissions: string[]
let search: string
const replace = vi.fn()

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture', getToken: async () => 'fixture' }) }))
vi.mock('next/navigation', async original => ({
  ...await original<typeof import('next/navigation')>(),
  redirect: (href: string) => { throw new Error(`redirect ${href}`) },
  useRouter: () => ({ replace, refresh: () => {} }), usePathname: () => '/tickers/A', useSearchParams: () => new URLSearchParams(search),
}))

const json = (payload: unknown, status = 200): Answer => () => Response.json(payload, { status })
const domain = (state: string, coverageClass: string): Row => ({ state, coverageClass, recordCount: state === 'healthy' ? 12 : 0, latestKnownAt: state === 'healthy' ? '2026-12-18' : null, latestIngestedAt: null, sources: state === 'healthy' ? ['yahoo', 'sec'] : [] })
const tracked = (symbol: string, earnings = 'healthy'): Row => ({ symbol, readinessState: 'partial', coreStatus: 'healthy', domains: {
  financialStatements: domain('healthy', 'required'), marketMetrics: domain('healthy', 'required'), earningsEvents: domain(earnings, 'required'), corporateActions: domain('not_observed', 'observational'), filings: domain('not_observed', 'observational') } })
const coverage = (rows: Row[]): Row => ({ available: true, reason: null, total: rows.length, summary: { trackedTickers: 9, coreHealthy: 0, coreMissing: 0, coreUnavailable: 0, unavailableDomains: [] }, rows })
const entry = (symbol: string, overrides: Row = {}): Row => ({
  registry_key: `${symbol}|us|NASDAQ`, input_symbol: symbol, normalized_symbol: symbol, exchange: 'NASDAQ', exchange_mic: 'XNAS', currency: 'USD', region: 'us', instrument_type: 'equity', status: 'active', validation_status: 'validated', promotion_status: 'promoted',
  validation_reason: PRIVATE, last_validated_at: null, updated_at: '2026-12-01T08:00:00Z', suspension_reason: null, suspended_at: null, review_by: null, validation_flow_run_id: null, backfill_flow_run_id: null, onboarding_flow_run_id: null, review_overdue: null, ...overrides })
const requests = (items: Row[], next_cursor: string | null = null): Row => ({ items, next_cursor, evaluated_at: '2026-12-22T09:00:00Z' })
const summary = (overrides: Row = {}): Row => ({
  ticker: 'A', lifecycle_state: 'active', suspension_reason: null, suspended_at: null, review_by: null, coverage: { firstPriceDate: null, lastPriceDate: null }, profile: { description: PRIVATE },
  asset: { registryKey: 'A|us|NASDAQ', region: 'us', exchange: 'NASDAQ', exchangeMic: 'XNAS', currency: 'USD', name: PRIVATE },
  listings: { available: true, items: [{ symbol: 'A', exchange: 'NASDAQ', exchangeMic: 'XNAS', country: 'US', isCurrent: true }, { symbol: 'A.PA', exchange: null, exchangeMic: 'XPAR', country: 'FR', isCurrent: false }] }, ...overrides })
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
const section = (rows: Row[], overrides: Row = {}): Row => ({ available: true, reason: PRIVATE, symbol: 'A', count: rows.length, rows, ...overrides })
const metric = (overrides: Row = {}): Row => ({ symbol: 'A', metric: 'pe_ratio', value: null, currency: null, observationDate: '2026-12-18', knownAt: '2026-12-18T00:00:00', source: 'yahoo', sourceUpdatedAt: null, ingestedAt: null, methodologyVersion: null, dataQualityFlags: { [PRIVATE]: PRIVATE }, ...overrides })
const result = (eventId: string, overrides: Row = {}, when: Row = {}): Row => ({ eventId, ...overrides,
  when: { day: '2026-11-10', hour: '16:05', until: null, lastDay: null, hourIs: 'exact', timezone: 'America/New_York', at: '2026-11-10T21:05:00Z', state: 'out', dayIs: null, knownOn: '2026-11-10', ...when } })
const job = (id: string, ticker: string): Row => ({ job_id: id, analysis_type: 'data_ops_rebuild', ticker: 'MARKET', status: 'completed', created_at: '2026-12-19T10:00:00Z', started_at: null, finished_at: null, error_message: PRIVATE,
  params: { domain: 'market', mode: 'rebuild_from_start_date', dry_run: true, scope: { scope_type: 'ticker', ticker, start_date: '2026-12-01', end_date: '2026-12-02' } }, result: null })

const at = (resource: string, symbol = 'A') => `/v1/admin/tickers/${symbol}/${resource}`
const COVERAGE = '/v1/admin/data-control/coverage', REQUESTS = '/v1/admin/tickers/requests', SESSIONS = '/v1/admin/analyst/data-ops/coverage', JOBS = '/v1/admin/analyst/data-ops/rebuild-jobs', LIFECYCLE = '/v1/admin/tickers/lifecycle'

beforeEach(() => {
  calls = []; search = ''; permissions = ['backoffice.access']; replace.mockClear()
  answers = {
    [at('summary')]: json(summary()), [REQUESTS]: json(requests([entry('A'), entry('AA', { status: 'suspended' })])), [COVERAGE]: json(coverage([tracked('AA', 'missing'), tracked('A')])),
    '/v1/instruments/index': json({ generatedAt: '2026-12-22T09:00:00Z', version: 'v', items: [{ id: 'A', kind: 'company', name: 'Alpha', exchange: 'NASDAQ', exchangeMic: 'XNAS', hasSignals: false }] }),
    '/v1/admin/entities/resolve': json({ available: true, resolved: true, entity: { entityId: '0d95ea94-0000-0000-0000-000000003d78', legalName: 'Alpha Legal', homeCountry: 'FR', lei: null }, provenance: { attachMethod: 'direct_isin', attachConfidence: 'high', resolutionConfidence: 0.98 } }),
    [SESSIONS]: json({ expected_calendar: 'xnys_trading_sessions_v1', days: [{ date: ago(4), status: 'ok' }, { date: ago(3), status: 'missing' }, { date: ago(0), status: 'missing' }] }),
    [at('ohlc')]: json([{ date: ago(4), close: 12.5 }]), [JOBS]: json({ jobs: [job('one', 'A'), job('two', 'AA')] }),
    [LIFECYCLE]: json({ items: [], running: [], running_truncated: false, evaluated_at: '2026-12-22T09:00:00Z', next_cursor: null }),
  }
  vi.stubEnv('BACKEND_BASE_URL', BACKEND)
  vi.stubGlobal('TextEncoder', TextEncoder)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal('fetch', async (url: URL | string) => {
    const { pathname, search: query } = new URL(url, BACKEND)
    if (pathname === '/v1/admin/me') return Response.json({ user_id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', permissions })
    calls.push(pathname + query)
    return (answers[pathname] ?? json({ detail: 'Not Found' }, 404))()
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

/** With every part that arrives later. */
async function html(params: Params = {}, symbol = 'A'): Promise<string> {
  const { prerenderToNodeStream } = await import('react-dom/static.node')
  const { prelude } = await prerenderToNodeStream(await TickerPage({ params: Promise.resolve({ symbol }), searchParams: Promise.resolve(params) }))
  let markup = ''
  for await (const part of prelude) markup += part
  return markup
}
const text = (markup: string) => markup.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')
const shown = async (params?: Params, symbol?: string) => text(await html(params, symbol))

test('the overview joins the readings of this ticker, and of no other', async () => {
  const markup = await html(), page = text(markup)
  for (const words of ['Alpha', 'Nasdaq', 'USD', 'price missing', 'Alpha Legal', 'France', 'direct_isin', '0.98', 'yahoo, sec', 'Prices dry run completed, rows not counted', 'A.PA', 'Paris, FR', 'No suspension is recorded']) expect(page).toContain(words)
  // AA is suspended and has a gap.
  expect(page).not.toMatch(/Suspended|Earnings missing/)
  expect(markup).not.toContain('selected=two')
  expect(markup).not.toContain(PRIVATE)
  // Without React's cache the two parts that use the jobs ask twice here.
  const once = calls.filter(call => !call.startsWith(JOBS))
  expect(new Set(once).size).toBe(once.length)
  expect(calls).toContain(`${at('ohlc')}?period_days=95`)
})

test('a tab reads the header and its own operation', async () => {
  answers[at('market-metrics')] = json(section([metric()]))
  const markup = await html({ tab: 'metrics' })
  expect(text(markup)).toContain('Not recorded')
  expect(markup).not.toContain(PRIVATE)
  expect(calls).toContain(`${at('market-metrics')}?latestOnly=true&limit=1000`)
  expect(calls.filter(call => /ohlc|rebuild-jobs|lifecycle|pipelines/.test(call))).toEqual([])
  expect(calls).toHaveLength(7)
})

test('the symbol is upper case in the address, and one outside the form is never asked', async () => {
  await expect(html({ tab: 'metrics' }, 'a')).rejects.toThrow('redirect /tickers/A?tab=metrics')
  expect(await shown({}, '%5EGSPC')).toContain("This symbol can't be read here")
  expect(calls).toEqual([])
  answers[at('summary')] = json({ detail: 'Invalid parameters: ticker' }, 422)
  const refused = await shown()
  expect(refused).toContain('It may still exist.')
  expect(refused).not.toContain('No ticker')
})

test('a ticker does not exist only when every list says so', async () => {
  answers[at('summary')] = json({ detail: 'ticker_summary_not_found' }, 404)
  expect(await shown()).toContain('No summary has been built for A.')
  answers[REQUESTS] = json(requests([entry('AA')])); answers[COVERAGE] = json(coverage([tracked('AA')]))
  expect(await shown()).toContain('No ticker A')
  answers[REQUESTS] = json({ detail: PRIVATE }, 503)
  const unread = await shown()
  expect(unread).toContain('A could not be checked')
  expect(unread).not.toContain('No ticker')
  delete answers[REQUESTS]; delete answers[at('summary')]
  expect(await shown()).toContain('It may exist. Not on this backend yet: the registry, the summary.')
  // Asking again can still find this one.
  answers[at('summary')] = json({ detail: PRIVATE }, 503)
  expect(await shown()).toContain('It may exist. Not every list was read.')
})

test('a listing that the registry does not explain is of this ticker only, and asking again says the same', async () => {
  answers[at('summary')] = answers[at('ohlc')] = json({ detail: 'listing_lifecycle_unavailable' }, 503)
  const part = await html()
  expect(text(part)).toContain('The registry does not say what this listing is. Ticker summary could not be read.')
  expect(text(part)).toContain('The registry does not say what this listing is. Prices could not be read.')
  expect(text(part)).not.toMatch(/Try again|lifecycle_unavailable/)
  answers[REQUESTS] = json(requests([])); answers[COVERAGE] = json(coverage([]))
  const whole = await shown()
  expect(whole).toContain('The registry does not say what this listing is')
  expect(whole).not.toMatch(/No ticker|Try again/)
})

test('the price and the sessions fail apart', async () => {
  answers[at('ohlc')] = json({ detail: PRIVATE }, 409)
  const conflict = await html()
  expect(text(conflict)).toContain("Adjusted prices can't be used.")
  expect(text(conflict)).toContain('Session stored')
  expect(conflict).not.toContain(PRIVATE)
  answers[at('ohlc')] = json([]); answers[SESSIONS] = json({}, 503)
  const none = await shown()
  expect(none).toContain('No prices stored')
  expect(none).toContain('Sessions could not be read')
  expect(none).not.toContain('price missing')
})

test('the calendar of another country proves no gap', async () => {
  answers[at('summary')] = json(summary({ asset: { registryKey: null, region: 'eu', exchange: null, exchangeMic: 'XSWX', currency: 'CHF' } }))
  const page = await shown()
  expect(page).toContain('The exchange calendar is not known.')
  expect(page).not.toContain('price missing')
})

test('a backend without the new routes keeps the rest and links to the old pages', async () => {
  for (const path of [at('summary'), at('ohlc'), LIFECYCLE]) delete answers[path]
  const page = await shown()
  for (const words of ['Alpha Legal', 'Not on this backend yet. Ticker summary.', 'Not on this backend yet. Suspension history.', 'Not on this backend yet. Other listings.', 'Not on this backend yet. Pipelines.', 'Repair jobs that name A']) expect(page).toContain(words)
  for (const [tab, old] of [['metrics', '/market-metrics'], ['statements', '/financial-statements'], ['filings', '/filings'], ['earnings', '/earnings-events'], ['actions', '/corporate-actions']]) expect(await html({ tab })).toContain(`href="${old}"`)
})

test('the relations tell what is not allowed from what failed and from what is not known', async () => {
  answers[at('summary')] = json({ detail: PRIVATE }, 503); answers['/v1/admin/ops/pipelines'] = json({ detail: PRIVATE }, 403); answers[JOBS] = json({ jobs: PRIVATE })
  const page = await shown()
  for (const words of ['You can’t read Pipelines. GET /v1/admin/ops/pipelines', 'The answer could not be read. Repair jobs.', 'Other listings could not be read.']) expect(page).toContain(words)
  expect(page).not.toMatch(/Other listings not known|No related object/)
  answers[at('summary')] = json(summary({ listings: { available: false, items: [] } }))
  expect(await shown()).toContain('Other listings not known.')
})

test('a registry that was not read is said beside the state of the summary', async () => {
  answers[REQUESTS] = json({ detail: PRIVATE }, 403)
  expect(await shown()).toContain('Registry Active You can’t read Registry. GET /v1/admin/tickers/requests')
  answers[REQUESTS] = json({ detail: PRIVATE }, 503)
  expect(await shown()).toContain('Registry Active Registry could not be read.')
})

test('the header does not say that there is no price while the page shows one', async () => {
  answers[SESSIONS] = json({ expected_calendar: 'xnys_trading_sessions_v1', days: [] })
  answers[at('summary')] = json(summary({ coverage: { firstPriceDate: '2001-01-02', lastPriceDate: ago(4) } }))
  const page = await shown()
  expect(page).toContain('Sessions not known')
  expect(page).not.toContain('No price stored')
  answers[at('ohlc')] = json([])
  const without = await shown()
  expect(without).toContain('No adjusted prices for the last 95 days.')
  expect(without).not.toContain('No prices stored')
})

test('after the end of the published calendar no session is expected', async () => {
  const end = `The published calendar of this exchange ends on ${ago(4)}.`
  answers[SESSIONS] = json({ expected_calendar: 'xnys_trading_sessions_v1', days: [{ date: ago(4), status: 'ok', reason: null }, { date: ago(3), status: 'unknown', reason: end }, { date: ago(2), status: 'unknown', reason: end }] })
  const page = await shown()
  expect(page).toMatch(/Expected sessions not known after \w+ \d+ \. The published calendar of this exchange ends there\./)
  expect(page).toContain('Sessions not verified')
  expect(page).toContain('Adjusted prices, 1 session')
})

test('a value is not asked why it is empty', async () => {
  answers[at('financial-statements')] = json(section([{ lineItemId: 'revenue', periodType: 'annual', value: 5 }, { lineItemId: 'debt', periodType: 'annual', value: null, emptyReason: 'not_reported' }]))
  const markup = await html({ tab: 'statements' })
  const keys = [...markup.matchAll(/data-row-key="([^"]+)"/g)].map(([, key]) => key.replace(/&#x27;/g, "'").replace(/&amp;/g, '&'))
  const open = async (key: string) => { search = `tab=statements&selected=${encodeURIComponent(key)}`; return shown({ tab: 'statements', selected: key }) }
  expect(await open(keys[0])).not.toMatch(/Why empty|Why no growth/)
  expect(await open(keys[1])).toContain('Why empty not_reported')
})

test('an empty tab, one that was not read and one without a match are not the same', async () => {
  const path = at('corporate-actions')
  answers[path] = json(section([]))
  expect(await shown({ tab: 'actions' })).toContain('No corporate actions stored')
  expect(await shown({ tab: 'actions', asOf: '2026-01-02' })).toContain('Nothing matches')
  expect(calls).toContain(`${path}?asOf=2026-01-02&limit=500`)
  answers[path] = json(section([], { available: false }))
  const unread = await shown({ tab: 'actions' })
  expect(unread).toContain('Corporate actions could not be read')
  expect(unread).not.toContain('stored')
})

test('a cut list says so', async () => {
  answers[at('financial-statements')] = json(section([{ lineItemId: 'revenue', periodType: 'annual' }], { truncated: true }))
  expect(await shown({ tab: 'statements' })).toContain('The list is cut at 1,000 rows. Narrow the filters.')
  answers[at('filings')] = json(section(Array.from({ length: 500 }, (_, n) => ({ eventId: `f${n}`, formType: '8-K' }))))
  expect(await shown({ tab: 'filings' })).toContain('More may exist.')
})

test('the earnings never take the currency of the ticker', async () => {
  answers[at('earnings-events/latest')] = json(section([result('e', { fiscalPeriod: 'Q3', eventStatus: 'other', epsActual: 0 })]))
  search = 'tab=earnings&selected=e%7Cnull'
  const page = await shown({ tab: 'earnings', selected: 'e|null' })
  expect(page).toContain('Currency not recorded for these amounts. Latest known values, not point in time.')
  expect(page).toContain('When Nov 10, 2026 · 16:05, New York time Time details 21:05 UTC · hour given by the source · read on Nov 10, 2026')
  expect(page).not.toMatch(/Confirmed|Report time|old version/)
})

test('an old version of a result is never a figure that is missing', async () => {
  const path = at('earnings-events'), due = { state: 'due', at: '2026-11-10T21:05:00Z' }
  const old = result('old', { eventStatus: 'estimated' }, due), now = result('now', { eventStatus: 'estimated' }, { ...due, day: '2026-11-12' })
  const listed = (latest: () => Response) => { answers[path] = () => new URLSearchParams(calls.at(-1)!.split('?')[1]).get('latestOnly') === 'true' ? latest() : Response.json(section([now, old])) }
  const open = (key: string) => { search = `tab=earnings&show=history&selected=${key}%7Cnull`; return shown({ tab: 'earnings', show: 'history', selected: `${key}|null` }) }
  listed(() => Response.json(section([now])))
  const replaced = await open('old')
  expect(replaced).toContain('Estimated, old version')
  expect(replaced).toContain('When Nov 10, 2026 · 16:05, New York time')
  expect(replaced).toContain('Version old version')
  expect(replaced).not.toContain('no figure yet')
  // The one in force has its own words.
  expect(replaced).toContain('Expected Nov 12, 2026')
  expect(await open('now')).toContain('When Expected Nov 12, 2026 · we have no figure yet')
  // Without the versions in force, nothing is said of either.
  listed(() => Response.json({ detail: PRIVATE }, { status: 503 }))
  const unread = await open('now')
  expect(unread).toContain('Estimated, version in force not read')
  expect(unread).not.toMatch(/no figure yet|old version|Expected Nov/)
})

test('a suspended ticker says why and since when', async () => {
  answers[at('summary')] = json(summary({ lifecycle_state: 'suspended', suspension_reason: 'provider_unavailable', suspended_at: '2026-12-01T00:00:00Z', review_by: '2026-12-02T00:00:00Z' }))
  const page = await shown()
  expect(page).toContain('Provider unavailable. Review by')
  expect(page).toContain('Review overdue.')
  expect(page).toContain('Suspended in the summary')
  expect(page).toContain('Active in the registry')
})

test('the repair is a link only with its permission', async () => {
  expect(await shown()).toContain('Dry run repair needs POST /v1/admin/analyst/data-ops/rebuild-jobs')
  permissions = ['*', 'backoffice.access', 'POST /v1/admin/analyst/data-ops/rebuild-jobs']
  expect(await html()).toContain('/data/jobs?new=1&amp;target=ticker&amp;ticker=A')
})

test('the date filter asks only with a whole date', () => {
  vi.useFakeTimers()
  render(<DateFilter />)
  const field = screen.getByLabelText('Known by')
  // A new year is typed over a date that was whole.
  fireEvent.change(field, { target: { value: '2026-01-01' } })
  fireEvent.change(field, { target: { value: '0202-01-01' } })
  vi.runAllTimers()
  expect(replace).not.toHaveBeenCalled()
  fireEvent.change(field, { target: { value: '2026-01-02' } })
  vi.runAllTimers()
  expect(replace.mock.calls[0][0]).toContain('asOf=2026-01-02')
  vi.useRealTimers()
})
