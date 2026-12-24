// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import OnboardingPage from '@/app/(admin)/universe/onboarding/page'
import { AdminPermissionsProvider } from '@/components/admin/AdminPermissions'
import type { OperationId } from '@/lib/admin-api/operations'
import { keepRequest, keptRequest, parseRequest } from '@/lib/universe/follow'
import type { Params } from '@/lib/universe/address'

// Synthetic answers of the backend.
type Row = Record<string, unknown>
const PRIVATE = 'private-text-never-echo', NOW = '2026-12-22T09:00:00Z', OLD = '2026-12-10T08:00:00Z'
const ONE = 'POST /v1/admin/tickers/request', MANY = 'POST /v1/admin/tickers/backfill-bulk'
const found = (symbol: string, overrides: Row = {}): Row => ({
  display_symbol: symbol, source_symbol: symbol, name: `${symbol} Holdings`, provider_symbol: symbol, onboard_symbol: symbol, onboard_region: 'us', onboard_exchange: 'NASDAQ', country: 'US', listing_country: 'US', source_exchange: 'NASDAQ',
  source_isin: null, source_etf: 'SMH', theme: 'Semiconductors', resolution_source: 'provider', resolution_confidence: 0.914, is_onboardable: true, not_onboardable_reason: null, already_tracked: false, readiness_state: null, ...overrides })
const preview = (candidates: Row[], reason: string | null = null) => ({ query: 'a', region_hint: null, candidates, reason })
const frontier = (candidates: Row[], overrides: Row = {}) => ({ generatedAt: NOW, summary: { candidateCount: candidates.length }, adjacentCandidates: candidates.map(item => ({ ...item, themes: ['Water'], etfs: ['PHO'], registryStatus: null })),
  untappedThemes: [{ theme: 'Uranium', etfs: ['URA'], totalConstituents: 40, trackedConstituents: 6, onboardableCount: 20 }], ...overrides })
const entry = (symbol: string, status: string, overrides: Row = {}): Row => ({
  registry_key: `${symbol}|us|NASDAQ`, input_symbol: symbol, normalized_symbol: symbol, exchange: 'NASDAQ', exchange_mic: 'XNAS', currency: 'USD', region: 'us', instrument_type: 'equity', status, validation_status: 'x', promotion_status: 'x',
  validation_reason: null, last_validated_at: null, updated_at: OLD, suspension_reason: null, suspended_at: null, review_by: null, validation_flow_run_id: null, backfill_flow_run_id: null, onboarding_flow_run_id: null, review_overdue: null, ...overrides })
const registry = (items: Row[], next_cursor: string | null = null) => ({ items, next_cursor, evaluated_at: NOW })
const run = (id: string, name: string, stateType: string) => ({ id, name, deploymentName: 'x/ticker-onboarding', state: stateType, stateType, stateName: stateType, startTime: '2026-12-22T09:01:00Z', endTime: stateType === 'RUNNING' ? null : '2026-12-22T09:03:00Z', url: null })
const overview = (recentRuns: Row[] = []) => ({ uiUrl: null, generatedAt: NOW, workPools: [], scheduledRuns: [], recentRuns, recentFailures: [], errors: [], deployments: [] })

const BACKEND = 'https://backend.fixture.invalid'
const PREVIEW = '/v1/admin/tickers/onboarding-preview', FRONTIER = '/v1/admin/analyst/relationship-map/frontier', REQUESTS = '/v1/admin/tickers/requests', RUNS = '/v1/admin/ops/prefect/overview'
let answers: Record<string, (search: string) => Response>
let calls: string[], sent: { path: string; body: unknown }[], permissions: string[], write: () => Response | Promise<Response>
const push = vi.fn()
const router = { push, replace: vi.fn(), refresh: vi.fn() }

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture', getToken: async () => 'fixture' }) }))
vi.mock('next/navigation', async original => ({
  ...await original<typeof import('next/navigation')>(),
  redirect: (href: string) => { throw new Error(`redirect ${href}`) },
  useRouter: () => router, usePathname: () => '/universe/onboarding', useSearchParams: () => new URLSearchParams(window.location.search),
}))
const json = (payload: unknown, status = 200) => () => Response.json(payload, { status })

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
  HTMLDialogElement.prototype.close = function close() { if (this.open) { this.open = false; this.dispatchEvent(new Event('close')) } }
})
beforeEach(() => {
  calls = []; sent = []; permissions = ['backoffice.access', ONE, MANY]; push.mockClear(); router.refresh.mockClear(); sessionStorage.clear(); window.history.replaceState(null, '', '/universe/onboarding?q=a')
  write = json({ result: 'scheduled', onboarding_flow_run_id: 'run-1' })
  answers = { [PREVIEW]: json(preview([found('ARM'), found('MRVL'), found('SU.PA', { onboard_region: 'eu', onboard_exchange: 'EPA' }), found('OLDX', { already_tracked: true })])), [FRONTIER]: json(frontier([found('ARM')])), [REQUESTS]: json(registry([])), [RUNS]: json(overview()) }
  vi.stubEnv('BACKEND_BASE_URL', BACKEND)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal('fetch', async (url: URL | string, init?: RequestInit) => {
    if (String(url).startsWith('/api/admin/')) { sent.push({ path: String(url), body: JSON.parse(String(init?.body)) }); return write() }
    const { pathname, search } = new URL(url, BACKEND)
    if (pathname === '/v1/admin/me') return permissions.length ? Response.json({ user_id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', permissions }) : new Response(null, { status: 403 })
    calls.push(pathname + search)
    return (answers[pathname] ?? json({ detail: 'Not Found' }, 404))(search)
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const operations = () => [...(permissions.includes(ONE) ? ['tickers.request'] : []), ...(permissions.includes(MANY) ? ['tickers.backfill-bulk'] : [])] as OperationId[]
const page = async (params: Params) => <AdminPermissionsProvider operations={operations()}>{await OnboardingPage({ searchParams: Promise.resolve(params) })}</AdminPermissionsProvider>
async function show(params: Params) {
  cleanup()
  window.history.replaceState(null, '', `/universe/onboarding?${new URLSearchParams(Object.entries(params).flatMap(([name, value]) => [value ?? []].flat().map(item => [name, item])))}`)
  render(await page(params))
  return document.body.textContent ?? ''
}
const box = (symbol: string) => screen.getByRole<HTMLInputElement>('checkbox', { name: `Select ${symbol}` })
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })

let again: () => Promise<void>
/** Selects, asks, and brings the page that the browser asked for. `again` reads that page once more, without the check. */
async function ask(...symbols: string[]) {
  router.refresh.mockClear()
  window.history.replaceState(null, '', '/universe/onboarding?q=a')
  const user = userEvent.setup(), view = render(await page({ q: 'a' }))
  for (const symbol of symbols) await user.click(box(symbol))
  await user.click(button(symbols.length > 1 ? `Onboard ${symbols.length} tickers` : `Onboard ${symbols[0]}`))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(router.refresh).toHaveBeenCalledOnce()
  view.rerender(await page({ q: 'a', check: new URLSearchParams(window.location.search).getAll('check') }))
  expect(window.location.search).toBe('?q=a')
  again = async () => view.rerender(await page({ q: 'a' }))
  return user
}

test('nothing is searched before there is something to search', async () => {
  expect(await show({})).toContain('Search covers companies held by the ETFs we read.')
  expect(calls).toEqual([])
  expect(await show({ q: 'A'.repeat(201) })).toContain('Use up to 200 characters.')
  expect(calls).toEqual([])
})

test('a long code breaks between its words', async () => {
  answers[PREVIEW] = json(preview([found('ARM', { is_onboardable: false, not_onboardable_reason: 'provider_symbol_unresolved' })]))
  expect(await show({ q: 'a' })).toContain('provider_symbol_unresolved')
  expect(document.querySelector('td [class*="whole"]')?.innerHTML).toBe('provider_<wbr>symbol_<wbr>unresolved')
})

test('the page gives the bar with the selection the height that it has', async () => {
  const resized: (() => void)[] = []
  vi.stubGlobal('ResizeObserver', class { constructor(callback: () => void) { resized.push(callback) } observe() {} disconnect() {} })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(103)
  await show({ q: 'a' }); resized.forEach(callback => callback())
  const height = () => document.documentElement.style.getPropertyValue('--selection-height')
  expect(height()).toBe('103px')
  cleanup(); vi.restoreAllMocks()
  expect(height()).toBe('')
})

test('no match is not said to be proof, and each failure has its own words', async () => {
  answers[PREVIEW] = json(preview([], 'no_canonical_identity_match'))
  expect(await show({ q: 'a' })).toContain("The search also returns nothing when its source can't be read.")
  for (const [source, path] of [['search', PREVIEW], ['frontier', FRONTIER]]) {
    for (const [answer, words] of [[json({ detail: PRIVATE }, 403), `GET ${path}`], [json({ detail: 'Not Found' }, 404), 'Not on this backend yet'], [json({ detail: PRIVATE }, 503), 'could not be read'], [json({ candidates: PRIVATE }), 'The answer could not be read']] as const) {
      answers[path] = answer
      const shown = await show(source === 'search' ? { q: 'a' } : { source })
      expect(shown).toContain(words)
      expect(shown).not.toContain(PRIVATE)
      expect(shown).not.toMatch(/No match found|No candidates/)
    }
  }
})

test('the search says when it was cut, and the frontier how much it has', async () => {
  answers[PREVIEW] = json(preview(Array.from({ length: 25 }, (_, index) => found(`T${index}`))))
  expect(await show({ q: 'a' })).toContain('The first 25 matches are shown. Narrow the search.')
  answers[FRONTIER] = json(frontier([found('ARM')], { summary: { candidateCount: 61 } }))
  const shown = await show({ source: 'frontier' })
  expect(shown).toContain('1 of 61')
  expect(shown).toMatch(/Uranium6 of 4020/)
  answers[FRONTIER] = json(frontier([]))
  expect(await show({ source: 'frontier' })).toContain('The relationship map has no untracked company to propose.')
})

test('without any permission to ask there are no boxes', async () => {
  permissions = ['backoffice.access']
  const shown = await show({ q: 'a' })
  expect(shown).toContain("You can't start onboarding.")
  expect(shown).toContain(ONE)
  expect(screen.queryByRole('checkbox', { name: /^Select / })).toBeNull()
  expect(shown).toContain('Ready to add')
})

test('a permission for one ticker does not reach for two', async () => {
  permissions = ['backoffice.access', ONE]
  const user = userEvent.setup()
  await show({ q: 'a' })
  await user.click(box('ARM'))
  expect(button('Onboard ARM').disabled).toBe(false)
  await user.click(box('MRVL'))
  expect(button('Onboard 2 tickers').disabled).toBe(true)
  expect(document.body.textContent).toContain(`Needs ${MANY}`)
})

test('only what is ready is selected, of one exchange, and 60 at most', async () => {
  const user = userEvent.setup()
  await show({ q: 'a' })
  expect(box('OLDX').disabled).toBe(true)
  await user.click(box('ARM')); await user.click(box('SU.PA'))
  expect(document.body.textContent).toContain('Choose one exchange at a time')
  expect(button('Onboard 2 tickers').disabled).toBe(true)
  answers[FRONTIER] = json(frontier(Array.from({ length: 61 }, (_, index) => found(`T${index}`))))
  await show({ source: 'frontier' })
  for (const item of screen.getAllByRole('checkbox', { name: /^Select / }).slice(0, 60)) item.click()
  await screen.findByText('60 of 60 selected')
  expect(box('T60').disabled).toBe(true)
  expect(box('T59').disabled).toBe(false)
  await user.click(box('T0'))
  expect(box('T60').disabled).toBe(false)
}, 20000)

test('a change of source warns before it clears the selection', async () => {
  const user = userEvent.setup()
  await show({ q: 'a' })
  await user.click(box('ARM')); await user.click(screen.getByRole('radio', { name: 'Frontier' }))
  expect(push).not.toHaveBeenCalled()
  expect(document.body.textContent).toContain('Your selection will be cleared.')
  await user.click(button('Go to Frontier'))
  expect(push).toHaveBeenCalledWith('/universe/onboarding?source=frontier')
  expect(document.body.textContent).toContain('0 of 60 selected')
})

test('one ticker: the registry is read, then the question, then one request', async () => {
  const user = await ask('ARM')
  expect(calls.filter(call => call.startsWith(REQUESTS))).toEqual([`${REQUESTS}?q=ARM&status=pending_validation&status=rejected&status=active&status=suspended&limit=200`])
  const dialog = screen.getByRole('dialog')
  expect(dialog.textContent).toContain('Onboard ARM (US, NASDAQ)?')
  expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancel' }))
  await user.dblClick(button('Start onboarding'))
  await waitFor(() => expect(push).toHaveBeenCalledWith('/universe/onboarding?q=a&follow=ARM%7Cus%7CNASDAQ'))
  expect(sent).toEqual([{ path: '/api/admin/tickers.request', body: { ticker: 'ARM', region: 'us', exchange: 'NASDAQ' } }])
  expect(parseRequest(keptRequest('ARM|us|NASDAQ'), 'ARM|us|NASDAQ')).toEqual({ action: 'onboard', registryKey: 'ARM|us|NASDAQ', updatedAt: null, readAt: NOW, runId: 'run-1', answered: true })
  expect(document.body.textContent).toContain('0 of 60 selected')
})

test('several tickers: one reading of the region, without the active ones, and one request', async () => {
  answers[REQUESTS] = json(registry([entry('ARM', 'active'), entry('NVTS', 'rejected')]))
  answers[PREVIEW] = json(preview([found('ARM'), found('MRVL'), found('NVTS')]))
  write = json({ result: 'scheduled', requested_count: 2, flow_run_id: 'parent', region: 'us' })
  const user = await ask('ARM', 'MRVL', 'NVTS')
  expect(calls.filter(call => call.startsWith(REQUESTS))).toHaveLength(1)
  const dialog = screen.getByRole('dialog').textContent
  expect(dialog).toContain('Onboard 2 tickers (US, NASDAQ)?')
  expect(dialog).toContain('1 already active, not included.')
  expect(dialog).toContain('NVTS is marked as rejected.')
  await user.click(button('Start 2 runs'))
  await waitFor(() => expect(push).toHaveBeenCalled())
  expect(sent).toEqual([{ path: '/api/admin/tickers.backfill-bulk', body: { tickers: ['MRVL', 'NVTS'], region: 'us', exchange: 'NASDAQ' } }])
  const kept = (symbol: string) => parseRequest(keptRequest(`${symbol}|us|NASDAQ`), `${symbol}|us|NASDAQ`)
  expect([kept('ARM'), kept('MRVL')?.updatedAt, kept('NVTS')?.updatedAt, kept('NVTS')?.runId]).toEqual([null, null, OLD, null])
})

test('a suspended, pending or active ticker has no question, and neither has a registry that was not read', async () => {
  for (const [status, words] of [['suspended', 'Onboarding does not lift a suspension.'], ['pending_validation', 'ARM already has a request.'], ['active', 'ARM is already active.']]) {
    answers[REQUESTS] = json(registry([entry('ARM', status)]))
    await ask('ARM')
    expect(document.body.textContent).toContain(words)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button('Onboard ARM').disabled).toBe(true)
    cleanup()
  }
  // By prefix the backend also finds this one, which is another ticker.
  answers[REQUESTS] = json(registry([entry('ARMK', 'active')]))
  await ask('ARM')
  expect(screen.queryByRole('dialog')).not.toBeNull()
  cleanup()
  for (const answer of [json({ detail: PRIVATE }, 503), json(registry([], 'more'))]) {
    answers[REQUESTS] = answer
    await ask('ARM')
    expect(document.body.textContent).toContain('The registry could not be read.')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button('Try again').disabled).toBe(false)
    cleanup()
  }
  expect(sent).toEqual([])
})

test('without an entry of that exchange, the one of another exchange of the region counts', async () => {
  for (const [asked, listed] of [[null, 'NASDAQ'], ['NASDAQ', 'default']]) {
    answers[PREVIEW] = json(preview([found('ARM', { onboard_exchange: asked })]))
    answers[REQUESTS] = json(registry([entry('ARM', 'suspended', { registry_key: `ARM|us|${listed}` })]))
    await ask('ARM')
    expect(document.body.textContent).toContain('Onboarding does not lift a suspension.')
    expect(screen.queryByRole('dialog')).toBeNull()
    cleanup()
  }
})

test('the registry of many is read up to ten pages, or it was not read', async () => {
  answers[REQUESTS] = json(registry([], 'more'))
  await ask('ARM', 'MRVL')
  expect(calls.filter(call => call.startsWith(REQUESTS))).toHaveLength(10)
  expect(document.body.textContent).toContain('The registry could not be read.')
})

test('an answer that started nothing says so, and a lost one is not sent again', async () => {
  for (const [result, words] of [['already_active', 'ARM is already active. Nothing was started.'], ['already_pending', 'ARM already has a request. Nothing was started.']]) {
    write = json({ result })
    const user = await ask('ARM')
    await user.click(button('Start onboarding'))
    await screen.findByText(words)
    expect(sessionStorage.length).toBe(0)
    cleanup()
  }
  expect(push).not.toHaveBeenCalled()
  sent = []
  write = json({}, 504)
  const user = await ask('ARM')
  await user.click(button('Start onboarding'))
  await screen.findByText("We don't know if it was sent")
  expect(screen.getByRole('link', { name: 'Read the registry' }).getAttribute('href')).toContain('follow=ARM')
  expect(sent).toHaveLength(1)
  expect(parseRequest(keptRequest('ARM|us|NASDAQ'), 'ARM|us|NASDAQ')?.answered).toBe(false)
})

test('the page that is read again does not take away the question or a lost answer', async () => {
  let arrive = (_: Response) => {}
  write = () => new Promise<Response>(resolve => { arrive = resolve })
  const user = await ask('ARM')
  await again()
  await user.click(button('Start onboarding'))
  await again()
  expect(screen.getByRole('dialog')).toBeTruthy()
  arrive(Response.json({}, { status: 504 }))
  await screen.findByText("We don't know if it was sent")
  await again()
  expect(screen.getByText("We don't know if it was sent")).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Read the registry' }).getAttribute('href')).toContain('follow=ARM')
  await user.click(button('Close'))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Read the registry' }))
  expect(document.body.textContent).toContain('0 of 60 selected')
  expect(button('Onboard').disabled).toBe(true)
  expect(document.body.textContent).toContain("We don't know if the request for ARM was sent.")
  expect(screen.getByRole('link', { name: 'Read the registry' }).getAttribute('href')).toBe('/universe/onboarding?q=a&follow=ARM%7Cus%7CNASDAQ')
  expect(sent).toHaveLength(1)
  // The followed request says it from here on.
  window.history.replaceState(null, '', '/universe/onboarding?q=a&follow=ARM%7Cus%7CNASDAQ')
  await again()
  expect(document.body.textContent).not.toContain('the request for ARM')
  expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Selection' }))
})

test('a lost request is still said after the page is loaded again, until it is followed', async () => {
  write = json({}, 504)
  const user = await ask('ARM')
  await user.click(button('Start onboarding'))
  await screen.findByText("We don't know if it was sent")
  await user.click(button('Close'))
  expect(await show({ q: 'a' })).toContain("We don't know if the request for ARM was sent.")
  expect(await show({ q: 'a', follow: 'ARM|us|NASDAQ' })).not.toContain('the request for ARM')
  expect(await show({ q: 'a' })).not.toContain('the request for ARM')
})

test('a second request that the address already follows reads the page again', async () => {
  const follow = 'ARM|us|NASDAQ'
  window.history.replaceState(null, '', `/universe/onboarding?${new URLSearchParams({ q: 'a', follow })}`)
  const user = userEvent.setup(), view = render(await page({ q: 'a', follow }))
  await user.click(box('ARM')); await user.click(button('Onboard ARM'))
  view.rerender(await page({ q: 'a', check: follow, follow }))
  router.refresh.mockClear()
  await user.click(button('Start onboarding'))
  await waitFor(() => expect(router.refresh).toHaveBeenCalledOnce())
  expect(push).not.toHaveBeenCalled()
})

test('a detail that opened while the registry was read closes under the question, which it does not cover', async () => {
  await ask('ARM')
  window.history.replaceState(null, '', '/universe/onboarding?q=a&selected=ARM%7Cus%7CNASDAQ')
  await again()
  await waitFor(() => expect(window.location.search).toBe('?q=a'))
  expect(screen.getByRole('dialog').closest('[data-work]')).toBeNull()
})

test('an answer that is not known is not taken for a request that was accepted', async () => {
  for (const result of ['queued', undefined]) {
    write = json({ result, onboarding_flow_run_id: 'run-1' })
    const user = await ask('ARM')
    await user.click(button('Start onboarding'))
    await screen.findByText("We don't know if it was sent")
    expect(parseRequest(keptRequest('ARM|us|NASDAQ'), 'ARM|us|NASDAQ')?.answered).toBe(false)
    cleanup()
  }
  expect(push).not.toHaveBeenCalled()
})

test('what the registry said of other tickers asks nothing of these', async () => {
  const user = userEvent.setup(), view = render(await page({ q: 'a' }))
  await user.click(box('ARM')); await user.click(button('Onboard ARM'))
  view.rerender(await page({ q: 'a', check: ['MRVL|us|NASDAQ'] }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(button('Onboard ARM').disabled).toBe(false)
  expect(sent).toEqual([])
})

test('a registry that is not served or not allowed is not one that failed', async () => {
  for (const [answer, words] of [[json({ detail: 'Not Found' }, 404), 'Not on this backend yet. The registry.'], [json({ detail: PRIVATE }, 403), `You can’t read the registry. GET ${REQUESTS}`]] as const) {
    answers[REQUESTS] = answer
    await ask('ARM')
    expect(document.body.textContent).toContain(words)
    expect(screen.queryByRole('dialog')).toBeNull()
    cleanup()
    keepRequest({ action: 'onboard', registryKey: 'ARM|us|NASDAQ', updatedAt: null, readAt: NOW, runId: null, answered: true })
    expect(await show({ follow: 'ARM|us|NASDAQ' })).toContain(words.replace(/the registry/i, 'Registry'))
    expect(await show({ follow: ['ARM|us|NASDAQ', 'MRVL|us|NASDAQ'] })).toContain(words)
    sessionStorage.clear()
  }
})

test('a run service that cannot be reached started nothing, for one and for many', async () => {
  for (const [status, symbols, start] of [[503, ['ARM'], 'Start onboarding'], [409, ['ARM', 'MRVL'], 'Start 2 runs']] as const) {
    write = json({ message: 'x' }, status)
    const user = await ask(...symbols)
    await user.click(button(start))
    await screen.findByText("Nothing was started. The run service can't be reached.")
    expect(sessionStorage.length).toBe(0)
    cleanup()
  }
})

test('many are followed each by its entry, in one reading after the runs', async () => {
  const keys = ['ARM', 'MRVL', 'NVTS', 'ZZZ', 'RUNS'].map(symbol => `${symbol}|us|NASDAQ`)
  for (const registryKey of keys) keepRequest({ action: 'onboard', registryKey, updatedAt: null, readAt: NOW, runId: null, answered: true })
  const LATER = '2026-12-22T09:02:00Z', named = (symbol: string, state = 'COMPLETED') => run(symbol, `onboard-${symbol.toLowerCase()}-us-nasdaq`, state)
  answers[RUNS] = json(overview([named('ARM'), named('MRVL'), named('NVTS'), named('RUNS', 'RUNNING')]))
  answers[REQUESTS] = () => Response.json({ ...registry([entry('ARM', 'active', { updated_at: LATER }), entry('MRVL', 'rejected', { updated_at: LATER, validation_reason: 'market_required_failed:market_daily_empty' }), entry('NVTS', 'rejected', { updated_at: LATER, validation_reason: PRIVATE })], 'more'), evaluated_at: '2026-12-22T09:05:00Z' })
  const shown = await show({ follow: keys })
  expect(shown).toContain('Request sent for 5 tickers. Follow each ticker for its result.')
  expect(shown).toContain('ARM is active. Check its data.')
  expect(shown).toContain('MRVL was rejected. market_required_failed:market_daily_empty')
  expect(shown).toContain('NVTS was rejected. Not recognised')
  expect(shown).toContain('Not known yet.')
  expect(shown).toContain('The run is in progress.')
  expect(shown).not.toContain(PRIVATE)
  // The entry can say pending before the run of that ticker is in the list.
  answers[RUNS] = json(overview([run('other', 'other', 'COMPLETED')]))
  answers[REQUESTS] = json(registry([entry('ARM', 'pending_validation', { updated_at: LATER })]))
  expect(calls.map(call => call.split('?')[0])).toEqual([RUNS, REQUESTS])
  expect(calls[1]).not.toContain('q=')
  expect(await show({ follow: keys })).toContain('ARM is still pending. The run is not listed.')
})

test('a rejected onboarding says why', async () => {
  const key = 'ARM|us|NASDAQ'
  keepRequest({ action: 'onboard', registryKey: key, updatedAt: null, readAt: NOW, runId: 'run-1', answered: true })
  answers[RUNS] = json(overview([run('run-1', 'x', 'COMPLETED')]))
  answers[REQUESTS] = () => Response.json({ ...registry([entry('ARM', 'rejected', { updated_at: '2026-12-22T09:02:00Z', validation_reason: 'market_required_failed:market_daily_empty' })]), evaluated_at: '2026-12-22T09:05:00Z' })
  const shown = await show({ follow: key })
  expect(shown).toContain('Onboard ARM Rejected')
  expect(shown).not.toContain('Not changed')
  expect(shown).toContain('ARM was rejected.')
  expect(shown).toContain('market_required_failed:market_daily_empty')
})

test('who is not admitted reads nothing', async () => {
  permissions = []
  await expect(OnboardingPage({ searchParams: Promise.resolve({ q: 'a' }) })).rejects.toThrow()
  expect(calls).toEqual([])
})
