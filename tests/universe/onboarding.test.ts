import assert from 'node:assert/strict'
import { test } from 'vitest'
import { matchesFilters } from '@/lib/ui/filters'
import { cleanOnboardingAddress, facetsOf, isOneListing, judge, onboardingFilters, onboardingQuestion, onboardingValues, parseFrontier, parseSearch, readOnboardingAddress, type Target } from '@/lib/universe/onboarding'

// Synthetic answers of the backend.
type Row = Record<string, unknown>
const NOW = '2026-12-22T09:00:00Z'
const found = (symbol: string, overrides: Row = {}): Row => ({
  display_symbol: symbol, source_symbol: symbol, name: `${symbol} Holdings`, provider_symbol: symbol, onboard_symbol: symbol, onboard_region: 'us', onboard_exchange: 'NASDAQ', country: 'US', listing_country: 'US',
  source_exchange: 'NASDAQ', source_isin: null, source_etf: 'SMH', theme: 'Semiconductors', resolution_source: 'provider', resolution_confidence: 0.914, is_onboardable: true, not_onboardable_reason: null, already_tracked: false, readiness_state: null, ...overrides })
const search = (...candidates: Row[]) => parseSearch({ query: 'q', region_hint: null, candidates, reason: null }).candidates
const only = (overrides: Row) => search(found('ARM', overrides))[0]
const target = (ticker: string, exchange: string | null = 'NASDAQ'): Target => search(found(ticker, { onboard_exchange: exchange }))[0].target!
const entry = (ticker: string, status: string, updatedAt = '2026-12-10T08:00:00Z') => ({ registryKey: `${ticker}|us|NASDAQ`, status, updatedAt })

test('only a company that a request can name exactly is ready', () => {
  assert.deepEqual([only({}).state, only({}).target], ['ready', { key: 'ARM|us|NASDAQ', ticker: 'ARM', region: 'us', exchange: 'NASDAQ', listing: 'US, NASDAQ' }])
  assert.equal(only({ onboard_exchange: null }).target?.key, 'ARM|us|default')
  assert.equal(only({ already_tracked: true, is_onboardable: false }).state, 'tracked')
  assert.deepEqual(only({ is_onboardable: false, not_onboardable_reason: 'provider_symbol_unresolved' }).state, { blocked: 'provider_symbol_unresolved' })
  assert.deepEqual(only({ is_onboardable: false, not_onboardable_reason: 'free text of a person' }).state, { blocked: null })
  for (const none of [null, '']) assert.equal(only({ onboard_region: none }).state, 'no_region')
  // A region or an exchange the request would refuse, or change.
  for (const wrong of [{ onboard_region: 'latam' }, { onboard_exchange: 'a|b' }, { onboard_symbol: '^GSPC' }]) assert.deepEqual([only(wrong).state, only(wrong).target], [{ blocked: null }, null])
})

test('what is not there is null, and the exchange is never a guess', () => {
  const bare = only({ onboard_symbol: null, onboard_exchange: null, source_exchange: null, onboard_region: null, country: null, listing_country: null, name: '', theme: null, source_etf: null, resolution_source: null, resolution_confidence: null, is_onboardable: false })
  assert.deepEqual([bare.symbol, bare.exchange, bare.country, bare.listingCountry, bare.name, bare.themes, bare.confidence, bare.target], ['ARM', null, null, null, null, [], null, null])
  assert.equal(only({ onboard_exchange: null }).exchange, 'NASDAQ')
  assert.equal(only({}).registry, undefined)
})

test('a company of several funds is one row, and two without a symbol are not one', () => {
  const [one, ...rest] = search(found('ARM'), found('ARM', { source_etf: 'SOXX', theme: 'Chips' }))
  assert.deepEqual([one.etfs, one.themes, rest.length], [['SMH', 'SOXX'], ['Semiconductors', 'Chips'], 0])
  assert.equal(search(found('ARM'), found('ARM', { already_tracked: true }))[0].state, 'tracked')
  // One that cannot be added is not added because another fund says it can.
  for (const rows of [[{}, { is_onboardable: false }], [{ is_onboardable: false }, {}]]) assert.equal(search(...rows.map(item => found('ARM', item)))[0].target, null)
  assert.equal(search(found('ARM'), found('ARM', { onboard_exchange: 'NYSE' })).length, 2)
  // The registry says nothing of a company without a resolved listing: only the list of the fund does.
  const unresolved = { onboard_symbol: null, is_onboardable: false, country: null }
  const abb = (overrides: Row) => found('ABB', { ...unresolved, ...overrides })
  assert.deepEqual(search(abb({ listing_country: 'CH' }), abb({ listing_country: 'IN' })).map(item => [item.country, item.listingCountry]), [[null, 'CH'], [null, 'IN']])
  assert.equal(search(abb({ name: 'ABB Ltd' }), abb({ name: 'ABB India' })).length, 2)
  assert.equal(search(abb({ name: 'ABB Ltd' }), abb({ name: 'ABB LTD', source_etf: 'SOXX' })).length, 1)
  // One ISIN is one company, whatever else two funds say of it.
  assert.equal(search(abb({ source_isin: 'CH0012221716', listing_country: 'CH' }), abb({ source_isin: 'CH0012221716', listing_country: 'SE', name: 'ABB' })).length, 1)
})

test('an answer with a field missing, of another type or new is not read by halves', () => {
  for (const wrong of [{ is_onboardable: 'yes' }, { is_onboardable: undefined }, { already_tracked: null }, { display_symbol: null }, { resolution_confidence: '0.9' }]) assert.throws(() => search(found('ARM', wrong)))
  assert.throws(() => parseSearch({ query: 'q' }))
  const frontier = { generatedAt: NOW, summary: { candidateCount: 61 }, untappedThemes: [{ theme: 'Water', etfs: ['PHO'], totalConstituents: 40, trackedConstituents: 6, coverageRatio: 0.15, coverageGap: 0.85, onboardableCount: 20 }],
    adjacentCandidates: [{ ...found('ARM'), already_tracked: undefined, themes: ['A', 'B', 'C'], etfs: ['SMH'], registryStatus: 'rejected' }, { ...found('VRT'), themes: [], etfs: [], registryStatus: 'new_state' }] }
  const { total, themes, candidates } = parseFrontier(frontier)
  assert.deepEqual([total, themes, candidates.map(item => item.registry)], [61, [{ theme: 'Water', tracked: 6, total: 40, onboardable: 20 }], ['Rejected', null]])
  for (const wrong of [{ generatedAt: null }, { summary: {} }, { untappedThemes: null }, { adjacentCandidates: [{ ...found('ARM'), etfs: [], themes: null }] }, { untappedThemes: [{ ...frontier.untappedThemes[0], onboardableCount: null }] }]) assert.throws(() => parseFrontier({ ...frontier, ...wrong }))
})

test('a candidate that already has an entry says its state, and only a rejected one can be asked for', () => {
  const states = [['pending_validation', 'Pending validation'], ['suspended', 'Suspended'], ['rejected', 'Rejected'], ['new_state', null], [null, null]] as const
  const read = states.map(([registryStatus]) => parseFrontier({ generatedAt: NOW, summary: { candidateCount: 1 }, untappedThemes: [], adjacentCandidates: [{ ...found('ARM'), themes: [], etfs: [], registryStatus }] }).candidates[0])
  assert.deepEqual(read.map(({ state }) => state), [{ registry: 'Pending validation' }, { registry: 'Suspended' }, { registry: 'Rejected' }, 'ready', 'ready'])
  assert.deepEqual(read.map(({ target }) => target !== null), [false, false, true, true, true])
  assert.deepEqual(read.map(item => facetsOf(item).values?.can), ['', '', '1', '1', '1'])
})

test('the filters have only what was read', () => {
  const candidates = search(found('ARM'), found('SU.PA', { onboard_exchange: 'EPA', theme: 'Power' }), found('X', { is_onboardable: false })), spec = onboardingFilters('frontier', candidates)
  assert.deepEqual(spec.selects?.map(({ options }) => options.map(({ value }) => value)), [['', 'EPA', 'NASDAQ'], ['', 'Power', 'Semiconductors']])
  const shown = (params: Record<string, string>) => candidates.filter(item => matchesFilters(spec, onboardingValues(spec, params), facetsOf(item))).map(({ symbol }) => symbol)
  assert.deepEqual([shown({ exchange: 'EPA' }), shown({ theme: 'Semiconductors' }), shown({ can: '1' }), shown({ q: 'su.pa hold' }), shown({ exchange: 'LSE' })], [['SU.PA'], ['ARM', 'X'], ['ARM', 'SU.PA'], ['SU.PA'], ['ARM', 'SU.PA', 'X']])
})

test('the address keeps what the page understands, and the keys of one region', () => {
  const clean = (params: Record<string, string | string[]>, read = true) => {
    const asked = readOnboardingAddress(params), spec = onboardingFilters(asked.source, search(found('ARM')))
    return cleanOnboardingAddress(params, asked, read ? onboardingValues(spec, params) : undefined, asked.selected)
  }
  assert.equal(clean({ source: 'frontier', tab: 'frontier' }), '/universe/onboarding?source=frontier')
  assert.equal(clean({ q: 'arm', exchange: 'LSE', source: 'x' }), '/universe/onboarding?q=arm')
  assert.equal(clean({ q: 'arm', exchange: 'LSE' }, false), null)
  assert.equal(clean({ q: 'arm ', exchange: 'NASDAQ', can: '1', follow: ['ARM|us|NASDAQ', 'VRT|us|NYSE'] }), null)
  const keys = Array.from({ length: 70 }, (_, index) => `T${index}|us|default`)
  assert.equal(readOnboardingAddress({ follow: keys }).follow.length, 60)
  assert.deepEqual(readOnboardingAddress({ follow: ['A|us|default', 'B|eu|default'], check: ['x', 'A|us|default', 'A|us|default'] }), { source: 'search', q: '', follow: [], check: ['A|us|default'], selected: null })
})

test('one request has one region and one exchange, and none only goes with none', () => {
  assert.equal(isOneListing([target('ARM'), target('MRVL')]), true)
  assert.equal(isOneListing([target('ARM'), target('MRVL', null)]), false)
  assert.equal(isOneListing([target('ARM', null), target('MRVL', null)]), true)
})

test('the registry decides which are asked for, by the exact entry', () => {
  const arm = target('ARM'), mrvl = target('MRVL')
  assert.deepEqual(judge([arm], []), { send: [arm], active: [], blocked: [], rejected: [] })
  assert.deepEqual(judge([arm], [{ ...entry('ARM', 'active'), registryKey: 'ARM|us|default' }]).send, [arm])
  assert.deepEqual(judge([arm], [entry('ARM', 'active')]).blocked.map(({ text }) => text), ['ARM is already active. Onboarding it again would take it out of the rankings while it is checked.'])
  assert.deepEqual(judge([arm, mrvl], [entry('ARM', 'active')]), { send: [mrvl], active: [arm], blocked: [], rejected: [] })
  assert.deepEqual(judge([arm, mrvl], [entry('ARM', 'active'), entry('MRVL', 'active')]).blocked.length, 2)
  assert.deepEqual(judge([arm, mrvl], [entry('ARM', 'suspended'), entry('MRVL', 'pending_validation')]).blocked,
    [{ ticker: 'ARM', text: 'ARM is suspended. Onboarding does not lift a suspension.', pending: false }, { ticker: 'MRVL', text: 'MRVL already has a request.', pending: true }])
  assert.equal(judge([arm], [entry('ARM', 'new_state')]).send.length, 0)
  assert.deepEqual(judge([arm], [entry('ARM', 'rejected')]).rejected, [{ ticker: 'ARM', updatedAt: '2026-12-10T08:00:00Z' }])
})

test('the question names the target, the effect and what is not known', () => {
  const ask = (targets: Target[], ...entries: ReturnType<typeof entry>[]) => onboardingQuestion(judge(targets, entries), NOW)
  assert.deepEqual(ask([target('ARM')], entry('ARM', 'rejected')), {
    title: 'Onboard ARM (US, NASDAQ)?', target: 'ARM, US, NASDAQ', confirmLabel: 'Start onboarding', note: undefined,
    effect: 'This checks the ticker with the data provider, then loads its price history, earnings, fundamentals and technicals. If the check fails, the ticker is marked as rejected.',
    warnings: [{ title: 'The run may overlap the nightly run.', description: 'Its duration is not known.' },
      { title: 'Until the next full nightly build, public rankings and the market briefing may be incomplete, and may show only this ticker.' },
      { title: 'ARM is marked as rejected.', description: 'Its entry last changed on Dec 10, 2026.' }] })
  assert.equal(ask([target('ARM', null)]).title, 'Onboard ARM (US, default exchange)?')
  const many = ask(['A', 'B', 'C', 'D', 'E', 'F'].map(ticker => target(ticker)), entry('F', 'active'))
  assert.deepEqual(many, {
    title: 'Onboard 5 tickers (US, NASDAQ)?', target: 'A, B, C, and 2 more.', confirmLabel: 'Start 5 runs', note: '1 already active, not included.',
    effect: 'One run starts for each ticker. Tickers already active under the same symbol, region and exchange are skipped.',
    warnings: [{ title: 'The runs may overlap the nightly run.', description: 'Their duration is not known.' }, { title: 'Until the next full nightly build, public rankings and the market briefing may be incomplete.' }] })
})
