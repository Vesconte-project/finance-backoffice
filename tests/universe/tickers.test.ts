import assert from 'node:assert/strict'
import { test } from 'vitest'
import { parseCoverage } from '@/lib/answers/data-control-coverage'
import { parseTickerIndex } from '@/lib/answers/tickers-index'
import { cleanTickersAddress, filterTickers, gapSentence, isCut, isRepairable, joinNames, pageOffset, readTickersAddress, storedDay, tickerCounts, tickerFilters, unprovenDomains, unreadDomainsText } from '@/lib/universe/tickers'

// Synthetic answers of the backend.
type Row = Record<string, unknown>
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

const names = (...items: Parameters<typeof index>[0]) => ({ state: 'ok', data: parseTickerIndex(index(items)) }) as const
const spec = tickerFilters({ names: true, cut: false })
const address = (params: Record<string, string>) => readTickersAddress(params, spec)

test('a name and an exchange are only what the index says of that symbol', () => {
  const rows = parseCoverage(coverage(['AAA', 'BBB', 'AAA.L', 'CCC'].map(symbol => tracked(symbol)))).rows
  const tickers = joinNames(rows, names(indexed('AAA', { sibling_symbols: ['AAA.L'], lifecycle_state: 'active' }), indexed('BBB', { name: 'BBB', exchange: null, exchangeMic: null, lifecycle_state: 'suspended' })))
  assert.deepEqual(tickers.map(({ name, nameMissing, exchange, exchangeMissing, registry }) => [name ?? nameMissing, exchange?.text ?? exchangeMissing, registry]), [
    ['AAA Holdings', 'Nasdaq', null], ['not_recorded', 'not_recorded', 'Suspended'],
    // The other listing has the name of the company and its own exchange.
    ['AAA Holdings', 'not_known', null], ['not_known', 'not_known', null],
  ])
  assert.deepEqual(joinNames(rows, { state: 'unavailable' }).map(({ name, nameMissing, exchangeMissing }) => [name, nameMissing, exchangeMissing]), Array(4).fill([null, 'not_known', 'not_known']))
})

test('a domain that was not read has no count and hides the count of gaps', () => {
  const whole = parseCoverage(coverage([tracked('AAA'), tracked('BBB', { marketMetrics: 'missing' })]))
  assert.deepEqual([tickerCounts(whole).gaps, tickerCounts(whole).domains.marketMetrics?.covered], [1, 1])
  const partial = parseCoverage(coverage([tracked('AAA', { marketMetrics: 'unavailable' }), tracked('BBB', { earningsEvents: 'missing' })]))
  assert.deepEqual([tickerCounts(partial).gaps, tickerCounts(partial).domains.marketMetrics, tickerCounts(partial).all], [null, null, 2])
  assert.equal(partial.rows[0].domains.marketMetrics.recordCount, null)
  assert.deepEqual(unprovenDomains(partial, { q: '', missing: 'metrics', show: 'all' }), ['marketMetrics'])
  assert.deepEqual(unprovenDomains(partial, { q: '', missing: 'earnings', show: 'all' }), [])
  assert.deepEqual(gapSentence(partial.rows[0]), { missing: 0, text: 'Not every required domain was verified.' })
  assert.deepEqual(gapSentence(whole.rows[0]), { missing: 0, text: 'No required domain is missing.' })
  assert.deepEqual(gapSentence(whole.rows[1]), { missing: 1, text: 'Metrics have no stored record.' })
})

test('a list that was cut counts nothing and has only the search', () => {
  const cut = parseCoverage(coverage([tracked('AAA')], { total: 1001 }))
  assert.equal(isCut(cut), true)
  assert.deepEqual([tickerCounts(cut).all, tickerCounts(cut).gaps, tickerCounts(cut).domains.filings], [null, null, null])
  assert.deepEqual(Object.keys(tickerFilters({ names: true, cut: true })), ['search'])
})

test('the unread domains are named', () => {
  assert.equal(unreadDomainsText({ unavailableDomains: [] }), null)
  assert.equal(unreadDomainsText({ unavailableDomains: ['earningsEvents', 'financialStatements'] }), 'Statements and Earnings could not be read. The other domains were.')
  assert.equal(unreadDomainsText({ unavailableDomains: ['financialStatements', 'marketMetrics', 'earningsEvents', 'corporateActions', 'filings'] }), 'No coverage domain could be read.')
})

test('the filters look at the whole list and only a missing state is a gap', () => {
  const tickers = joinNames(parseCoverage(coverage([tracked('AAA', { filings: 'missing' }), tracked('BBB', { earningsEvents: 'missing' }), tracked('CCC', { earningsEvents: 'unavailable' })])).rows, names(indexed('AAA', { name: 'Zeta' }), indexed('BBB', { name: 'Alpha' })))
  const found = (params: Record<string, string>) => filterTickers(tickers, address(params), spec).map(({ symbol }) => symbol)
  assert.deepEqual(found({}), ['AAA', 'BBB', 'CCC'])
  assert.deepEqual(found({ show: 'gaps' }), ['BBB'])
  assert.deepEqual(found({ view: 'gaps' }), ['BBB'])
  assert.deepEqual(found({ missing: 'earnings' }), ['BBB'])
  assert.deepEqual(found({ q: 'zeta' }), ['AAA'])
  // What has no name goes to the end both ways.
  assert.deepEqual(found({ sort: 'company' }), ['BBB', 'AAA', 'CCC'])
  assert.deepEqual(found({ sort: '-company' }), ['AAA', 'BBB', 'CCC'])
})

test('the address loses what the page does not understand, and then stays', () => {
  const clean = (params: Record<string, string>, shown = { offset: 0, selected: null as string | null }) => cleanTickersAddress(params, spec, address(params), shown)
  assert.equal(clean({}), null)
  assert.equal(clean({ view: 'gaps', missing: 'prices', sort: 'price', x: '1', offset: '7', selected: 'NO' }), '/universe?show=gaps')
  assert.equal(clean({ q: 'x'.repeat(101) }), '/universe')
  // Still typing.
  assert.equal(clean({ q: 'new ' }), null)
  for (const params of [{ q: 'a b', show: 'gaps', sort: '-company', offset: '25', selected: 'AAA' }]) assert.equal(clean(params, { offset: 25, selected: 'AAA' }), null)
})

test('a page past the end is the last one', () => {
  assert.deepEqual([[0, 412], [30, 412], [9999, 412], [25, 25], [50, 0]].map(([offset, total]) => pageOffset(offset, total)), [0, 25, 400, 0, 0])
  assert.equal(pageOffset(50, Infinity), 50)
})

test('a time without a zone keeps the day that was stored', () => {
  assert.equal(storedDay('2026-12-18T23:30:00'), '2026-12-18')
  assert.equal(storedDay('2026-12-18T23:30:00Z'), '2026-12-18T23:30:00Z')
  assert.equal(storedDay('2026-12-18'), '2026-12-18')
  assert.deepEqual(['BRK-B', '^GSPC'].map(isRepairable), [true, false])
})
