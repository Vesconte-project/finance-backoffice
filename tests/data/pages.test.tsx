// @vitest-environment jsdom
import { type ReactElement } from 'react'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AtlasPage from '@/app/(admin)/data/atlas/page'
import EntitiesPage from '@/app/(admin)/data/entities/page'
import DomainsPage from '@/app/(admin)/data/(domains)/page'
import JobsPage from '@/app/(admin)/data/jobs/(list)/page'
import { AdminPermissionsProvider } from '@/components/admin/AdminPermissions'
import { OPERATIONS, permittedOperations } from '@/lib/admin-api/operations'

// Answers of the backend in their real shape, with invented values.
const SENTINEL = 'SENTINEL-FREE-TEXT'
const KEYS = ['adjusted_price_queue', 'derived_history', 'technical_coverage', 'prices_by_day', 'settled_prices', 'scorecard_dates']

type Sample = Record<string, unknown>
type Status = [status: string, code: string | null]

/** `states`: the sections that are not whole. An unavailable one has no field. */
function quality(fields: Sample = {}, states: Record<string, Status> = {}): Sample {
  const answer: Sample = {
    generated_at: '2026-12-22T09:01:00Z', window: { from: '2026-12-09', to: '2026-12-22' },
    sections: KEYS.map(key => ({ key, status: states[key]?.[0] ?? 'ok', error_code: states[key]?.[1] ?? null })),
    adjusted_price_queue: queue(), derived_history: { covers_two_laps: true, last_build_at: '2026-12-21T00:14:00Z', years: [year(2009, 2), year(2008, 0, 1)] },
    technical_coverage: coverage(),
    prices_by_day: [{ date: '2026-12-18', day_state: 'closed', rows: 650, weekday_without_rows: false }, { date: '2026-12-21', day_state: 'closed', rows: 0, weekday_without_rows: true }, { date: '2026-12-22', day_state: 'in_progress', rows: 115, weekday_without_rows: false }],
    settled_prices: { exchanges: [{ mic: 'XNYS', session: '2026-12-21', as_of: null, active: 315, with_price: 313, without_price: 2 }, { mic: 'XTAE', session: null, as_of: null, active: 1, with_price: null, without_price: null }], exchange_not_recorded: 2, exchange_not_mapped: 0, symbol_not_recorded: null },
    scorecard_dates: { latest_companies: 380, fullest_companies: 412, latest_is_partial: false, previous_is_partial: false }, ...fields,
  }
  for (const [key, [status]] of Object.entries(states)) if (status === 'unavailable') answer[key] = null
  return answer
}
const queue = (fields: Sample = {}) => ({ queue_total: 5, blocked_in_queue: 2, logical_date: '2026-12-18', observed_at: '2026-12-21T00:14:00Z', build_status: 'success', newer_unfinished: null, ...fields })
const year = (value: number, failed: unknown, interrupted: unknown = 0) => ({ year: value, failed_since_success: failed, interrupted_since_success: interrupted, last_outcome: SENTINEL })
const session = (state: string, date = '2026-12-21') => ({ date, state, expected: state === 'judged' ? 412 : null, usable_price: state === 'judged' ? 409 : null, written: state === 'judged' ? 408 : null })
const coverage = (fields: Sample = {}, build: Sample = {}) => ({
  technical_build: { status: 'success', ended_at: '2026-12-21T00:14:00Z', settlement: 'ok', newer_without_coverage: null, newer_scope: null, ...build }, covered_from: '2026-12-09', unrecognized_groups: 0,
  exchange_coverage: [{ group: 'mic:XNYS', sessions: [session('judged', '2026-12-18'), session('provisional')] }, { group: 'mic:XASX', sessions: [session('not_judged')] }, { group: 'exchange:LSE', sessions: [session('judged')] }],
  unjudged_groups: [{ group: 'mic:XLIS', companies: 1, reason: 'too_few_companies' }, { group: 'mic:XASX', companies: 6, reason: 'too_few_expected_on_settled_session' }], ...fields,
})

const domain = (name: string, fields: Sample = {}) => ({ domain: name, available: true, state: 'has_observations', rowCount: 10, latestObservationKnownAt: '2026-12-21T04:00:00', buildTelemetryAvailable: true, latestBuild: { status: 'success', endedAt: '2026-12-21T00:14:00Z', error: null }, latestFailedBuild: { error: SENTINEL }, ...fields })
const domains = (fields: Record<string, Sample> = {}) => ({ available: true, rows: ['financialStatements', 'marketMetrics', 'earningsEvents', 'corporateActions', 'filings'].map(name => domain(name, fields[name])) })
const covered = (state = 'healthy') => ({ state, coverageClass: 'required', recordCount: 3, latestKnownAt: '2026-12-18', latestIngestedAt: null, sources: ['yahoo'] })
const tickers = (total = 2) => ({ available: true, total, summary: { trackedTickers: total, coreHealthy: 2, coreMissing: 0, coreUnavailable: 0, unavailableDomains: [] },
  rows: ['AAPL', 'MC.PA'].map(symbol => ({ symbol, readinessState: null, coreStatus: 'healthy', domains: Object.fromEntries(['financialStatements', 'marketMetrics', 'earningsEvents', 'corporateActions', 'filings'].map(name => [name, covered()])) })) })

const tail = (fields: Sample = {}) => ({ availability: true, reason: null, batchId: 'entity-1', summary: { unresolvedMultiListingEntitiesCount: 2, segments: { multi_listing: 3, single_listing: 1 }, reasons: {} },
  rows: [tailRow('MC.PA'), tailRow('LVMUY', { reason: 'needs_manual_review' }), tailRow('SOLO', { segment: 'single_listing' }), tailRow('LOST', { importanceBucket: 'unknown', reason: 'a_new_reason' })], ...fields })
const tailRow = (symbol: string, fields: Sample = {}) => ({ symbol, listingName: SENTINEL, country: 'FR', marketCap: 1, importanceBucket: 'large', reason: 'no_anchor', segment: 'multi_listing', ...fields })
const listing = (symbol: string, resolutionStatus: string) => ({ symbol, country: 'FR', exchange: 'EURONEXT', attachMethod: 'gleif_isin', confidence: 0.98, resolutionStatus })
const entity = (entityId: string, listings: ReturnType<typeof listing>[], fields: Sample = {}) => ({ entityId, lei: null, legalName: 'LVMH', homeCountry: 'FR', resolutionStatus: 'resolved', listings, metadata: { note: SENTINEL }, ...fields })
const LVMH = entity('0d95ea94-0000-0000-0000-000000003d78', [listing('MC.PA', 'resolved'), listing('LVMUY', 'unresolved')])
const entities = (rows: unknown[] = [LVMH], count = rows.length) => ({ availability: true, reason: null, batchId: 'entity-1', count, rows })
const reviews = (rows: unknown[] = [{ symbol: 'PRX.AS', candidateLei: null, candidateLegalName: 'Prosus N.V.', reason: 'conflicting_lei', confidence: null, reviewState: 'conflict', evidence: { note: SENTINEL } }], count = rows.length) => ({ availability: true, reason: null, batchId: 'entity-1', queueAvailable: true, count, rows })

const atlasHealth = (fields: Sample = {}) => ({ generatedAt: '2026-12-22T09:01:00Z', status: 'current', expectedWeekStart: '2026-12-14', expectedAsOf: '2026-12-18', latestAsOf: '2026-12-18', companyCount: 391, zoneCount: 27, ...fields })
const atlasCoverage = (fields: Sample = {}) => ({ generatedAt: '2026-12-22T09:01:00Z', asOf: '2026-12-18', universeCount: 412, nodeCount: 393, excludedCount: 19, exclusionReasonsAvailable: false, exclusionReasons: [],
  countries: [{ country: 'FR', region: 'eu', universeCount: 41, nodeCount: 38, excludedCount: 3, coverageRatio: 0.9268 }, { country: 'UNKNOWN', region: 'us', universeCount: 1, nodeCount: 0, excludedCount: 1, coverageRatio: 0 }], ...fields })

const sample = { SENTINEL, quality, queue, coverage, domains, tickers, tail, entity, LVMH, entities, reviews, atlasHealth, atlasCoverage }

const { router, listeners } = vi.hoisted(() => ({ router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }, listeners: new Set<() => void>() }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  return { unstable_rethrow: () => {}, useRouter: () => router, usePathname: () => window.location.pathname, useSearchParams: () => new URLSearchParams(useSyncExternalStore(
    listener => { listeners.add(listener); return () => listeners.delete(listener) }, () => window.location.search)) }
})

const DATA = '/v1/admin/data-control', ANALYST = '/v1/admin/analyst'
const JOBS = OPERATIONS['data-ops.jobs.create'].permissions[0]
let answers: Record<string, unknown>
let permissions: string[]
let calls: string[]
const NO_SEARCH = { searchParams: Promise.resolve({}) }
const refused = (status: number, detail = 'Not Found', headers = {}) => () => Response.json({ detail }, { status, headers })

beforeEach(() => {
  vi.setSystemTime('2026-12-22T09:02:00Z')
  calls = []
  permissions = ['backoffice.access', JOBS]
  answers = {
    [`${DATA}/quality`]: sample.quality(), [`${DATA}/domains`]: sample.domains(), [`${DATA}/coverage`]: sample.tickers(),
    [`${ANALYST}/entity-layer/tail`]: sample.tail(), [`${ANALYST}/entity-layer/entities`]: sample.entities(), [`${ANALYST}/entity-layer/review`]: sample.reviews(),
    '/v1/admin/relationship-map/source-health': sample.atlasHealth(), [`${ANALYST}/relationship-map/coverage`]: sample.atlasCoverage(),
  }
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/v1/admin/me') return Response.json({ user_id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', permissions })
    calls.push(url.pathname + url.search)
    const answer = answers[url.pathname]
    return typeof answer === 'function' ? answer() : Response.json(answer ?? { detail: 'x' }, { status: answer ? 200 : 503 })
  })
  for (const name of ['pushState', 'replaceState'] as const) {
    const native = History.prototype[name]
    vi.spyOn(window.history, name).mockImplementation(function (this: History, ...args) { native.apply(window.history, args); for (const listener of listeners) listener() })
  }
  window.history.replaceState(null, '', '/data')
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks() })

async function show(page: Promise<ReactElement> | ReactElement) {
  const view = render(await page, { wrapper: ({ children }) => <AdminPermissionsProvider operations={permittedOperations(permissions)}>{children}</AdminPermissionsProvider> })
  expect(view.container.innerHTML).not.toContain(sample.SENTINEL)
  return view
}
const showEntities = (search: Record<string, string> = {}) => show(EntitiesPage({ searchParams: Promise.resolve(search) }))
const section = (name: string) => within(screen.getByRole('region', { name }))
const rowOf = (name: string, text: RegExp | string) => section(name).getByText(text).closest('tr')!.textContent
const says = (name: string) => screen.getByRole('region', { name }).textContent!
const COVERAGE = 'Coverage by exchange and session'
const BLOCKS = ['Queues', 'Rows per day', COVERAGE, 'Active tickers with a price']

test('the days are the newest first, with a bar for what was counted and no verdict', async () => {
  await show(DomainsPage(NO_SEARCH))
  const days = section('Rows per day').getAllByRole('row').slice(1).map(row => row.textContent)
  expect(days[0]).toMatch(/^Dec 22Still running.*115/)
  expect(days[1]).toMatch(/^Dec 21No rows on a weekday.*0/)
  expect(screen.getByRole('region', { name: 'Rows per day' }).querySelectorAll('tbody i')).toHaveLength(2)
})

test('a session says Settled only when the build checked it, and unjudged ones have no counts', async () => {
  await show(DomainsPage(NO_SEARCH))
  const rows = section(COVERAGE).getAllByRole('row').slice(1).map(row => row.textContent!)
  expect(rows.map(row => /Settled|Provisional|Not judged/.exec(row)![0])).toEqual(['Settled', 'Not judged', 'Provisional', 'Settled'])
  for (const row of rows.slice(1, 3)) expect(row).toMatch(/Counts not knownNot known/)
  expect(rows[0]).toContain('LSE (exchange code)')
  expect(says(COVERAGE)).not.toMatch(/with price/i)

  cleanup()
  answers[`${DATA}/quality`] = sample.quality({ technical_coverage: sample.coverage({}, { settlement: 'verdict_missing', newer_without_coverage: 'failed' }) })
  await show(DomainsPage(NO_SEARCH))
  expect(says(COVERAGE)).not.toContain('Settled')
  expect(says(COVERAGE)).toContain('The build did not check which sessions were provisional.')
  expect(says(COVERAGE)).toContain('A newer build has no coverage recorded.')
})

test('a provisional session has no counts, also when the backend sends a zero', async () => {
  answers[`${DATA}/quality`] = sample.quality({ technical_coverage: sample.coverage({ exchange_coverage: [{ group: 'mic:XNYS', sessions: [{ date: '2026-12-21', state: 'provisional', expected: 0, usable_price: 0, written: 0 }] }] }) })
  await show(DomainsPage(NO_SEARCH))
  const [, row] = section(COVERAGE).getAllByRole('row')
  expect(row.textContent).toMatch(/Counts not knownNot knownNot knownNot known/)
  expect(row.textContent).not.toMatch(/\b0\b|Expected 0/)
})

test('coverage without one exchange is rows that did not come, not a filter without a match', async () => {
  answers[`${DATA}/quality`] = sample.quality({ technical_coverage: sample.coverage({ exchange_coverage: [] }) })
  await show(DomainsPage(NO_SEARCH))
  expect(says(COVERAGE)).toContain('No rows were returnedCheck permissions.')
  expect(says(COVERAGE)).not.toMatch(/No sessions for this exchange|Clear filters/)
})

test('the queues keep apart what is zero, what is not known and what is too short to say', async () => {
  answers[`${DATA}/quality`] = sample.quality({ adjusted_price_queue: sample.queue({ queue_total: 0, blocked_in_queue: null, newer_unfinished: 'running_stale' }), derived_history: { covers_two_laps: false, years: [] } })
  await show(DomainsPage(NO_SEARCH))
  const queues = says('Queues')
  expect(queues).toContain('Adjusted prices waiting0at the end of the Dec 18 build')
  expect(queues).toContain('Blocked in this queueNot known')
  expect(queues).toContain('A newer build stopped without an end.')
  expect(queues).toContain('Years failing twiceNot enough history')
  expect(queues.indexOf('XASX: 6 companies')).toBeLessThan(queues.indexOf('XLIS: 1 company'))
  expect(queues).toContain('Its prices may have stopped.')
})

test('years and days that nobody can judge say so', async () => {
  const failing = async (history: Sample) => { cleanup(); answers[`${DATA}/quality`] = sample.quality({ derived_history: { last_build_at: null, ...history } }); await show(DomainsPage(NO_SEARCH)); return /Years failing twice(.*)Groups not judged/.exec(says('Queues'))![1] }
  expect(await failing({ covers_two_laps: null, years: [] })).toBe('Not known')
  expect(await failing({ covers_two_laps: true, years: [year(2009, null)] })).toBe('Not known')
  expect(await failing({ covers_two_laps: true, years: [year(2009, 0)] })).toBe('None')
  cleanup()
  answers[`${DATA}/quality`] = sample.quality({ prices_by_day: [{ date: '2026-12-18', day_state: 'closed', rows: 650, weekday_without_rows: null }, { date: '2026-12-17', day_state: 'a_new_state', rows: 640, weekday_without_rows: false }] })
  await show(DomainsPage(NO_SEARCH))
  for (const row of section('Rows per day').getAllByRole('row').slice(1)) expect(row.textContent).toMatch(/^Dec 1[78]Not verified/)
})

test.each([
  [['unavailable', 'read_failed'], /could not be read/], [['unavailable', 'not_recorded'], /No build has recorded this yet/], [['partial', 'empty'], /No rows were returned.*Check permissions/],
  [['partial', 'truncated'], /Only part of this was read/], [['partial', 'something'], /Part of this could not be read/], [['partial', 'newer_build_unfinished'], /These numbers are from the build of Dec 21\. A newer one has not finished or failed/],
] as [[string, string | null], RegExp][])('the coverage alone as %s does not touch the others', async (state, words) => {
  answers[`${DATA}/quality`] = sample.quality({}, { technical_coverage: state })
  await show(DomainsPage(NO_SEARCH))
  expect(says(COVERAGE)).toMatch(words)
  expect(says('Rows per day')).toContain('650')
  expect(says('Active tickers with a price')).toContain('US (XNYS calendar)')
})

test.each(['adjusted_price_queue', 'derived_history', 'technical_coverage', 'prices_by_day', 'settled_prices', 'scorecard_dates'])('%s without its field cannot be read, and is not a zero', async key => {
  answers[`${DATA}/quality`] = sample.quality({ [key]: null })
  await show(DomainsPage(NO_SEARCH))
  expect(screen.queryAllByText(/could not be read/i).length > 0).toBe(key !== 'scorecard_dates')
})

test.each([
  [refused(404), 'Not on this backend yet'], [refused(403, 'Forbidden'), 'GET /v1/admin/data-control/quality'], [refused(503), 'could not be read'], [{ sections: null }, 'The answer could not be read'],
  [refused(429, 'x', { 'retry-after': '30' }), 'Wait 30 seconds'],
])('without the quality answer the domains and the duplicates still work', async (answer, words) => {
  answers[`${DATA}/quality`] = answer
  await show(DomainsPage(NO_SEARCH))
  for (const block of BLOCKS) expect(says(block)).toContain(words)
  expect(rowOf('Domains', 'Statements')).toMatch(/Dec 21.*2 of 2.*Completed/)
  expect(section('Duplicates').getByRole('button')).toBeTruthy()
})

test('a 429 reads the page again once', async () => {
  answers[`${DATA}/quality`] = refused(429, 'x', { 'retry-after': '30' })
  vi.useFakeTimers({ now: new Date('2026-12-22T09:02:00Z') })
  const { rerender } = await show(DomainsPage(NO_SEARCH))
  act(() => vi.advanceTimersByTime(29_000))
  expect(router.refresh).not.toHaveBeenCalled()
  act(() => vi.advanceTimersByTime(1_000))
  expect(router.refresh).toHaveBeenCalledTimes(1)
  rerender(await DomainsPage(NO_SEARCH))
  act(() => vi.advanceTimersByTime(120_000))
  expect(router.refresh).toHaveBeenCalledTimes(1)
})

test('no button reads the page before the end of the wait', async () => {
  const limited = refused(429, 'x', { 'retry-after': '30' })
  for (const path of [...Object.keys(answers), `${ANALYST}/data-ops/rebuild-jobs`]) if (path !== '/v1/admin/me') answers[path] = limited
  for (const page of [() => DomainsPage(NO_SEARCH), () => EntitiesPage(NO_SEARCH), AtlasPage, () => JobsPage({ searchParams: Promise.resolve({}) })]) {
    vi.useFakeTimers({ now: new Date('2026-12-22T09:02:00Z') })
    await show(page())
    const off = () => screen.getAllByRole<HTMLButtonElement>('button', { name: /^(?:Read|Try) again$/ }).map(({ disabled }) => disabled)
    expect(new Set(off())).toEqual(new Set([true]))
    expect(screen.getAllByRole('button', { name: 'Read again' })).toHaveLength(1)
    act(() => vi.advanceTimersByTime(30_000))
    expect(new Set(off())).toEqual(new Set([false]))
    cleanup()
    vi.useRealTimers()
  }
})

test('the readings of the Atlas say why there is no time', async () => {
  answers['/v1/admin/relationship-map/source-health'] = refused(403, 'Forbidden')
  answers[`${ANALYST}/relationship-map/coverage`] = refused(404)
  await show(AtlasPage())
  expect(says('Readings')).toMatch(/Map healthNo permissionMap coverageNot on this backend yet/)
})

test('the domains take no zero from what was not read, and have no prices', async () => {
  answers[`${DATA}/domains`] = sample.domains({ financialStatements: { available: false, state: 'read_model_unavailable', rowCount: 0, buildTelemetryAvailable: null }, filings: { state: 'no_observations', latestObservationKnownAt: null, latestBuild: null } })
  answers[`${DATA}/coverage`] = sample.tickers(1001)
  await show(DomainsPage(NO_SEARCH))
  expect(rowOf('Domains', 'Statements')).toMatch(/Not verified.*Not known.*Not known/)
  expect(rowOf('Domains', 'Filings')).toMatch(/None.*Not known.*None recorded/)
  expect(says('Domains')).toContain('Not every ticker was read.')
  expect(says('Domains')).not.toMatch(/Prices/)
})

test('everything at zero asks for the permissions', async () => {
  answers[`${DATA}/quality`] = sample.quality({ prices_by_day: [], settled_prices: { exchanges: [], exchange_not_recorded: 0, exchange_not_mapped: 0, symbol_not_recorded: 0 } }, { prices_by_day: ['partial', 'empty'], settled_prices: ['partial', 'empty'] })
  answers[`${DATA}/domains`] = { available: true, rows: [] }
  await show(DomainsPage(NO_SEARCH))
  expect(screen.getByText('Every source returned zero.')).toBeTruthy()
})

test('a partial scorecard is said once, and an unread one says nothing', async () => {
  answers[`${DATA}/quality`] = sample.quality({ scorecard_dates: { latest_companies: 380, fullest_companies: 412, latest_is_partial: true, previous_is_partial: true } })
  await show(DomainsPage(NO_SEARCH))
  expect(screen.getByText('The newest scorecard covers 380 of 412 companies.')).toBeTruthy()
  expect(screen.queryByText(/previous scorecard/)).toBeNull()
})

test('a session opens beside the table, moves with the arrows and gives the focus back', async () => {
  await show(DomainsPage(NO_SEARCH))
  const user = userEvent.setup()
  await user.click(section(COVERAGE).getByText('LSE (exchange code)', { selector: 'th' }))
  const panel = () => screen.getByRole('complementary', { name: 'Detail' })
  expect(within(panel()).getByRole('heading', { level: 2 }).textContent).toBe('LSE (exchange code), Dec 21')
  expect(within(panel()).getByRole('link', { name: 'Dry run repair' }).getAttribute('href')).toBe('/data/jobs?new=1&domain=market&from=2026-12-21&to=2026-12-21')
  await user.keyboard('{ArrowDown}{ArrowDown}')
  await vi.waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 }).textContent).toBe('XNYS, Dec 21'))
  expect(panel().textContent).toContain('Last settled sessionDec 21')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('complementary', { name: 'Detail' })).toBeNull()
  expect(document.activeElement?.getAttribute('data-row-key')).toBe('mic:XNYS~2026-12-21')
  expect(calls.filter(call => call.startsWith(`${DATA}/quality`))).toHaveLength(1)
})

test('without the permission the dry run is off and names it', async () => {
  permissions = ['backoffice.access']
  window.history.replaceState(null, '', '/data?selected=mic:XNYS~2026-12-18')
  await show(DomainsPage(NO_SEARCH))
  expect((screen.getByRole('button', { name: 'Dry run repair' }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText(JOBS)).toBeTruthy()
})

test('the exchange filters its table alone, and values that were not read do nothing', async () => {
  window.history.replaceState(null, '', '/data?exchange=mic:NOPE&selected=nothing')
  await show(DomainsPage(NO_SEARCH))
  expect(section(COVERAGE).getAllByRole('row')).toHaveLength(5)
  expect(screen.queryByRole('complementary', { name: 'Detail' })).toBeNull()
  await userEvent.selectOptions(section(COVERAGE).getByLabelText('Exchange'), 'XNYS')
  expect(section(COVERAGE).getAllByRole('row')).toHaveLength(3)
  expect(window.location.search).toContain('exchange=mic%3AXNYS')
  expect(section('Active tickers with a price').getAllByRole('row')).toHaveLength(3)
  await userEvent.click(section(COVERAGE).getAllByRole('row')[1])
  expect(screen.getByRole('complementary', { name: 'Detail' })).toBeTruthy()
  await userEvent.selectOptions(section(COVERAGE).getByLabelText('Exchange'), 'XASX')
  expect(screen.queryByRole('complementary', { name: 'Detail' })).toBeNull()
})

test('the duplicates are read after a click, and none is not a proof', async () => {
  const path = `${ANALYST}/data-ops/duplicates`
  const group = { key: { ticker: 'AAPL', date: '2010-01-04' }, duplicate_count: 2, sample_rows: [{ note: sample.SENTINEL }] }
  await show(DomainsPage(NO_SEARCH))
  expect(says('Duplicates')).toContain('5,000 of the oldest price rows')
  expect(calls.some(call => call.startsWith(path))).toBe(false)
  await userEvent.click(section('Duplicates').getByRole('button'))
  expect(router.replace.mock.calls.map(([href]) => href)).toEqual(['/data?duplicates=1'])
  const ask = async (answer: unknown) => {
    cleanup()
    calls = []
    answers[path] = answer
    window.history.replaceState(null, '', '/data?duplicates=1')
    await show(DomainsPage({ searchParams: Promise.resolve({ duplicates: '1' }) }))
    expect(calls.filter(call => call.startsWith(path))).toEqual([`${path}?domain=market&limit=50`])
    expect(window.location.search).toBe('')
    return says('Duplicates')
  }
  expect(await ask({ status: 'ok', groups: [], unsupported: [], summary: { duplicate_groups: 0 } })).toContain('None found in the rows read.')
  expect(await ask({ status: 'ok', groups: [group], summary: { duplicate_groups: 60 } })).toMatch(/60 groups found in the rows read\. Showing 1 of 60\..*AAPL, 2010-01-04/)
  expect(await ask({ status: 'partial', groups: [], unsupported: [{ reason: sample.SENTINEL }], summary: { duplicate_groups: 0 } })).toContain('Not verified')
  expect(await ask(refused(503))).toContain('Duplicates could not be read')
})

test('the listings are grouped by company, and one without a company is never guessed', async () => {
  await showEntities()
  const rows = screen.getAllByRole('row').slice(1).map(row => row.textContent)
  expect(rows).toHaveLength(2)
  expect(rows[0]).toMatch(/^LVMHMC\.PA, LVMUY.*France.*LargeSeveral reasons$/)
  expect(rows[1]).toMatch(/^Entity not knownLOST.*Not known.*Not verified$/)
  expect(document.body.textContent).toContain('Unresolved 2')
  expect(screen.queryByText('Not every entity could be grouped.')).toBeTruthy()
  expect(calls.some(call => call.includes('entity-layer/summary'))).toBe(false)
  await userEvent.click(screen.getByText('LVMH'))
  const panel = screen.getByRole('complementary', { name: 'Detail' }).textContent
  expect(panel).toMatch(/0d95ea94…3d78.*MC\.PA.*0\.98.*Resolved.*LVMUY.*Unresolved.*Reasons may be incomplete/)
})

test('a missing count is not a zero, and only a served zero is empty', async () => {
  answers[`${ANALYST}/entity-layer/tail`] = sample.tail({ summary: {} })
  await showEntities()
  expect(document.body.textContent).not.toMatch(/Unresolved ?[02]/)
  cleanup()
  answers[`${ANALYST}/entity-layer/tail`] = sample.tail({ rows: [], summary: { unresolvedMultiListingEntitiesCount: 0, segments: { single_listing: 4 } } })
  await showEntities()
  expect(screen.getByText('No unresolved companies')).toBeTruthy()
  cleanup()
  answers[`${ANALYST}/entity-layer/tail`] = sample.tail({ rows: [], summary: { unresolvedMultiListingEntitiesCount: 0, segments: { multi_listing: 3 } } })
  await showEntities()
  expect(screen.getByText('The answer could not be read')).toBeTruthy()
})

test.each([
  [{ availability: false, reason: 'pointer_missing', summary: {}, rows: [] }, 'No entities are published'],
  [{ availability: false, reason: 'entity_layer_unavailable', summary: {}, rows: [] }, 'Entities could not be read'], [refused(403), 'GET /v1/admin/analyst/entity-layer/tail'],
])('without the list the page says why', async (answer, words) => {
  answers[`${ANALYST}/entity-layer/tail`] = answer
  await showEntities()
  expect(screen.getByText(words)).toBeTruthy()
})

test('without the companies the listings stay, one by one', async () => {
  answers[`${ANALYST}/entity-layer/entities`] = refused(503)
  await showEntities()
  expect(document.body.textContent).toContain('Listings could not be grouped by company.')
  expect(screen.getAllByRole('row')).toHaveLength(4)
  expect(screen.queryByLabelText('Country')).toBeNull()
})

test('a search reads every company, and one matched listing does not resolve it', async () => {
  answers[`${ANALYST}/entity-layer/entities`] = sample.entities([sample.LVMH], 140)
  await showEntities({ q: 'lvmh' })
  expect(calls).toContain(`${ANALYST}/entity-layer/entities?q=lvmh&limit=100`)
  expect(screen.getByText('1 of 2 listings resolved')).toBeTruthy()
  expect(screen.getByText('Showing 1 of 140.')).toBeTruthy()
  cleanup()
  answers[`${ANALYST}/entity-layer/entities`] = sample.entities([])
  await showEntities({ q: 'nothing' })
  expect(screen.getByText('No entity matches this search')).toBeTruthy()
})

test('the review queue is read only and invents no value', async () => {
  await showEntities({ view: 'review' })
  expect(screen.getByText('PRX.AS').closest('tr')!.textContent).toMatch(/Prosus N\.V\.LEI Not recordedconflicting_leiConflict/)
  await userEvent.click(screen.getByText('PRX.AS'))
  expect(screen.getByRole('complementary', { name: 'Detail' }).textContent).toMatch(/CandidateProsus N\.V\.LEINot recordedReasonconflicting_leiStateConflict$/)
  cleanup()
  window.history.replaceState(null, '', '/data/entities?view=review')
  // An older backend does not find these in the queue as it is stored.
  answers[`${ANALYST}/entity-layer/review`] = sample.reviews([{ symbol: 'PRX.AS', candidateLei: '724500', candidateLegalName: null, reason: 'conflicting_lei', confidence: null, reviewState: null, evidence: null }])
  await showEntities({ view: 'review' })
  expect(screen.getByText('PRX.AS').closest('tr')!.textContent).toBe('PRX.ASNot knownLEI 724500conflicting_leiNot known')
  expect(document.body.textContent).not.toContain('Confidence')
  expect(screen.getByText('Decisions are not made here.')).toBeTruthy()
  cleanup()
  answers[`${ANALYST}/entity-layer/review`] = { ...sample.reviews([]), queueAvailable: false }
  await showEntities({ view: 'review' })
  expect(screen.getByText('Review queue could not be read')).toBeTruthy()
  cleanup()
  window.history.replaceState(null, '', '/data/entities?view=review')
  answers[`${ANALYST}/entity-layer/review`] = sample.reviews([])
  await showEntities({ view: 'review' })
  expect(screen.getByText('No reviews in the queue')).toBeTruthy()
})

test.each([['review', 'Review queue', 'PRX.AS'], ['sources', 'Sources', 'GLEIF entity']])('a row chosen in %s keeps the view', async (view, label, row) => {
  answers[`${ANALYST}/entity-layer/source-health`] = { batchId: null, sources: [{ source: 'gleifEntity', available: true, expectedCount: 5, counts: {} }] }
  window.history.replaceState(null, '', `/data/entities?view=${view}`)
  await showEntities({ view })
  const chosen = () => screen.getByRole('radio', { checked: true }).textContent
  await userEvent.click(screen.getByText(row))
  const params = new URLSearchParams(window.location.search)
  expect([params.get('view'), params.has('selected'), chosen()]).toEqual([view, true, label])
  await userEvent.keyboard('{Escape}')
  expect([window.location.search, chosen()]).toEqual([`?view=${view}`, label])
})

test('a source that was not read has no counts', async () => {
  const counts = { cachedSuccess: 0, cachedNotFound: 0, cachedError: 0, cacheGaps: 0 }
  answers[`${ANALYST}/entity-layer/source-health`] = { batchId: null, sources: [{ source: 'gleifEntity', available: false, reason: sample.SENTINEL, expectedCount: 5, counts, sampleGaps: ['X'] }, { source: 'listingIsin', available: true, expectedCount: null, counts }] }
  await showEntities({ view: 'sources' })
  expect(screen.getByText('GLEIF entity').closest('tr')!.textContent).toBe('GLEIF entityNot verified' + ['Expected', 'Found', 'Not found', 'Errors', 'Gaps'].map(name => `${name} Not known`).join(''))
  expect(screen.getByText('Listing ISIN').closest('tr')!.textContent).toBe('Listing ISINReadExpected Not knownFound 0Not found 0Errors 0Gaps 0')
  expect(screen.getByText('Batch not known')).toBeTruthy()
  await userEvent.click(screen.getByText('GLEIF entity'))
  expect(screen.getByRole('complementary', { name: 'Detail' }).textContent).toMatch(/StateNot verifiedExpectedNot known.*GapsNot known$/)
})

test('the map says its week and never that it is up to date', async () => {
  await show(AtlasPage())
  expect(says('Health')).toMatch(/StateWeek to Dec 18.*Companies391/)
  expect(document.body.textContent).not.toMatch(/up to date/i)
  expect(rowOf('Countries', 'France')).toMatch(/38 of 41 on the map.*93%/)
  expect(rowOf('Countries', 'Not recorded')).toMatch(/0 of 1/)
  expect(says('Coverage')).toContain('Reasons are not recorded.')
})

test('without a map a served zero counts nothing', async () => {
  answers['/v1/admin/relationship-map/source-health'] = sample.atlasHealth({ status: 'missing', latestAsOf: null, companyCount: 0, zoneCount: 0 })
  answers[`${ANALYST}/relationship-map/coverage`] = sample.atlasCoverage({ asOf: null, nodeCount: 0, excludedCount: null })
  await show(AtlasPage())
  expect(says('Health')).toMatch(/Missing.*Newest mapNone publishedCompaniesNone publishedZonesNone published.*No weekly map is published\./)
  expect(says('Coverage')).toMatch(/No map to compare with\..*On the mapNot knownLeft outNot known/)
  expect(rowOf('Countries', 'France')).toMatch(/map not known/)
})

test('a late map is behind, except for the week that just closed', async () => {
  const stale = { status: 'stale', latestAsOf: '2026-12-11' }
  answers['/v1/admin/relationship-map/source-health'] = sample.atlasHealth(stale)
  answers[`${ANALYST}/relationship-map/coverage`] = refused(503)
  await show(AtlasPage())
  expect(says('Health')).toMatch(/Behind.*The newest map is from Dec 11\. Dec 18 was expected\./)
  expect(screen.getByText('Map coverage could not be read')).toBeTruthy()
  cleanup()
  answers['/v1/admin/relationship-map/source-health'] = sample.atlasHealth({ ...stale, generatedAt: '2026-12-19T09:00:00Z' })
  await show(AtlasPage())
  expect(says('Health')).not.toContain('Behind')
})
