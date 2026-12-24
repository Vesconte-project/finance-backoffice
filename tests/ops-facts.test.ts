import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { getRedirectUrl, unstable_getResponseFromNextConfig as respond } from 'next/experimental/testing/server'
import { test } from 'vitest'
import { parseAccessRoles } from '../lib/answers/access-roles'
import { COVERAGE_DOMAINS, parseCoverage } from '../lib/answers/data-control-coverage'
import { parseWeeklyHealth } from '../lib/atlas-weekly-admin'
import { accessEndingSoon, hasNoEnd, ownAccessEnd } from '../lib/ops/access'
import { atlasState } from '../lib/ops/atlas'
import { coverageCell, domainCount, missingRequired, tickersWithGaps } from '../lib/ops/coverage'
import { exchangeName, jobDomainName, needName, readinessName, regionName, registryName, siteTickerUrl, suspensionReason, validationReason } from '../lib/ops/names'
import { REDIRECTS, TICKER_REDIRECTS } from '../lib/ops/redirects'
import nextConfig from '../next.config'

type Row = Record<string, unknown>
const NOW = '2026-12-22T09:00:00Z'

// --- The weekly Atlas. The expected week begins on Monday the 14th and ends on Friday the 18th.

const weekly = (overrides: Row = {}) => atlasState(parseWeeklyHealth({ generatedAt: NOW, status: 'stale', expectedWeekStart: '2026-12-14', expectedAsOf: '2026-12-18', latestAsOf: '2026-12-11', companyCount: 0, zoneCount: 0, ...overrides }), date => `day ${date}`)

test('the state of the Atlas is a week or a sentence', () => {
  assert.deepEqual(weekly({ status: 'current', latestAsOf: '2026-12-18' }), { view: null, week: 'Week to day 2026-12-18', sentence: null })
  assert.deepEqual(weekly(), { view: { status: 'stale', label: 'Behind' }, week: null, sentence: 'The newest map is from day 2026-12-11. day 2026-12-18 was expected.' })
  assert.equal(weekly({ expectedAsOf: null }).sentence, 'The newest map is from day 2026-12-11.')
  assert.deepEqual([weekly({ status: 'missing', latestAsOf: null }).view?.status, weekly({ status: 'missing' }).sentence], ['missing', 'No weekly map is published.'])
  assert.equal(weekly({ status: 'calendar_unavailable' }).sentence, 'The market calendar could not be read.')
  for (const overrides of [{ status: 'new' }, { status: 'current', latestAsOf: null }]) assert.deepEqual([weekly(overrides).view?.status, weekly(overrides).sentence], ['unknown', 'The state of the map is not known.'])
})

test('a map that is newer than the expected one is not behind', () => {
  assert.deepEqual(weekly({ latestAsOf: '2026-12-18', expectedAsOf: '2026-12-17' }), { view: { status: 'unknown', label: 'Not verified' }, week: null, sentence: 'The state of the map is not known.' })
})

test('only on the weekend that closes a week is its map not seen yet', () => {
  for (const generatedAt of ['2026-12-19T00:00:00Z', '2026-12-20T23:59:59Z']) {
    assert.deepEqual([weekly({ generatedAt }).view?.status, weekly({ generatedAt }).sentence], ['unknown', 'This week’s map is not seen yet.'])
    assert.equal(weekly({ generatedAt, latestAsOf: '2026-12-04' }).view?.status, 'stale', 'an older map is behind on any day')
  }
  for (const generatedAt of ['2026-12-18T23:59:59Z', '2026-12-21T00:00:00Z']) assert.equal(weekly({ generatedAt }).view?.status, 'stale')
})

// --- Coverage

const REQUIRED = ['financialStatements', 'marketMetrics', 'earningsEvents']
const domains = (states: Row = {}): Row => Object.fromEntries(COVERAGE_DOMAINS.map(key => [key, { state: states[key] ?? 'healthy', coverageClass: REQUIRED.includes(key) ? 'required' : 'observational', recordCount: 0, latestKnownAt: '2026-12-01T00:00:00', latestIngestedAt: null, sources: [] }]))
const coverage = (rows: Row[], { total = rows.length, tracked, unavailable = [] }: { total?: number; tracked?: number; unavailable?: string[] } = {}) => parseCoverage({ available: true, reason: null, total,
  summary: { trackedTickers: tracked ?? total, coreHealthy: 0, coreMissing: 0, coreUnavailable: 0, unavailableDomains: unavailable },
  rows: rows.map((states, index) => ({ symbol: `T${index}`, readinessState: null, coreStatus: 'healthy', missingCoreDomains: [], unavailableCoreDomains: [], observedDomains: 5, domains: domains(states) })) })

test('the coverage cell comes from the state, never from the count', () => {
  const cell = (state: string, latestKnownAt: string | null = null) => coverageCell({ state, latestKnownAt }).show
  assert.deepEqual([cell('missing'), cell('not_observed'), cell('unavailable'), cell('new_state'), cell('healthy'), cell('healthy', '2026-12-01'), cell('candidate_only', '2026-12-01')],
    ['Missing', 'None', 'Not verified', 'Not verified', 'Not recorded', '2026-12-01', '2026-12-01'])
})

test('a domain is counted only when every ticker was read', () => {
  assert.deepEqual(domainCount(coverage([{}, { filings: 'not_observed' }, { filings: 'candidate_only' }, { filings: 'missing' }]), 'filings'), { covered: 2, missing: 1, total: 4 })
  assert.equal(domainCount(coverage([{}, { filings: 'unavailable' }]), 'filings'), null)
  assert.equal(domainCount(coverage([{}], { unavailable: ['filings'] }), 'filings'), null)
  assert.equal(domainCount(coverage([{}], { total: 2 }), 'filings'), null)
})

test('an answer to a search is not the whole list', () => {
  for (const read of [coverage([{}], { tracked: 412 }), coverage([], { tracked: 412 })]) assert.deepEqual([domainCount(read, 'marketMetrics'), tickersWithGaps(read)], [null, null])
})

test('the tickers with gaps need every required domain, and only those', () => {
  assert.equal(tickersWithGaps(coverage([{}, { marketMetrics: 'missing', earningsEvents: 'missing' }, { filings: 'missing' }, { corporateActions: 'unavailable' }])), 1)
  assert.equal(tickersWithGaps(coverage([{}])), 0)
  assert.equal(tickersWithGaps(coverage([{}, { marketMetrics: 'unavailable' }])), null)
  assert.equal(tickersWithGaps(coverage([{}], { total: 2 })), null)
  const [row] = coverage([{ marketMetrics: 'missing', earningsEvents: 'missing' }]).rows
  assert.deepEqual(missingRequired(row), ['marketMetrics', 'earningsEvents'])
  assert.equal(missingRequired({ ...row, domains: { ...row.domains, filings: { ...row.domains.filings, coverageClass: 'new' } } }), null)
})

// --- Access

const grant = (user_id: string, valid_until: string, overrides: Row = {}): Row => ({ id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', user_id, role_key: 'reader', user_status: 'active', valid_from: '2026-12-01T00:00:00Z', valid_until, revoked_at: null, state: 'active', effective: true, ...overrides })
const roles = (grants: Row[], grants_truncated = false) => parseAccessRoles({ evaluated_at: NOW, policy_version: '1', roles: [], grants, roles_truncated: false, grants_truncated })
const ANA = '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a01', RUI = '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a02'

test('access ends with its last grant that works', () => {
  const read = roles([grant(ANA, '2027-01-01T00:00:00Z'), grant(ANA, '2027-01-10T00:00:00Z'), grant(ANA, '2027-01-15T00:00:00Z', { effective: false }), grant(ANA, '2026-12-30T00:00:00Z', { role_key: 'other' }), grant(RUI, '2027-01-21T09:00:00Z')])
  assert.deepEqual(accessEndingSoon(read), [{ userId: ANA, role: 'other', until: '2026-12-30T00:00:00Z' }, { userId: ANA, role: 'reader', until: '2027-01-10T00:00:00Z' }])
  assert.deepEqual(ownAccessEnd(read, ANA), { state: 'ends', role: 'other', until: '2026-12-30T00:00:00Z' })
  assert.deepEqual(ownAccessEnd(read, RUI), { state: 'later' })
})

test('the year 9999 is access without an end, and it never ends soon', () => {
  const NEVER = '9999-12-31T00:00:00+00:00'
  assert.deepEqual([null, NEVER, '9999-12-31T00:00:00Z', '9998-12-31T23:30:00-01:00'].map(hasNoEnd), [true, true, true, true])
  // The year is the one in UTC.
  assert.deepEqual(['2027-01-17T00:00:00Z', '9998-12-31T00:00:00Z', '9999-01-01T00:30:00+01:00'].map(hasNoEnd), [false, false, false])
  const read = roles([grant(ANA, NEVER), grant(ANA, '2027-01-01T00:00:00Z'), grant(RUI, NEVER), grant(RUI, '2027-01-01T00:00:00Z', { role_key: 'other' })])
  assert.deepEqual(accessEndingSoon(read), [{ userId: RUI, role: 'other', until: '2027-01-01T00:00:00Z' }])
  assert.deepEqual(ownAccessEnd(read, ANA), { state: 'later' })
})

test('the end of my access is not known without a grant, or when the list was cut', () => {
  assert.deepEqual(ownAccessEnd(roles([]), ANA), { state: 'not_known' })
  assert.deepEqual(ownAccessEnd(roles([grant(ANA, '2027-01-01T00:00:00Z', { effective: false })]), ANA), { state: 'not_known' })
})

test('a list cut among the active grants says nothing of any end, and one cut after them does', () => {
  const active = grant(ANA, '2027-01-01T00:00:00Z'), ends = { role: 'reader', until: '2027-01-01T00:00:00Z' }
  for (const grants of [[active], []]) assert.deepEqual([accessEndingSoon(roles(grants, true)), ownAccessEnd(roles(grants, true), ANA)], [null, { state: 'not_known' }])
  const whole = roles([active, grant(RUI, '2026-12-02T00:00:00Z', { state: 'expired', effective: false })], true)
  assert.deepEqual([accessEndingSoon(whole), ownAccessEnd(whole, ANA)], [[{ userId: ANA, ...ends }], { state: 'ends', ...ends }])
})

// --- Names

test('a value that is not known here is a code or not known, never the nearest word', () => {
  assert.deepEqual([regionName('apac'), regionName('latam'), regionName(null)], [{ text: 'Asia-Pacific', code: false }, { text: 'latam', code: true }, null])
  assert.deepEqual([exchangeName({ mic: 'XPAR', exchange: 'x' }), exchangeName({ mic: 'XNEW', exchange: 'x' }), exchangeName({ mic: null, exchange: 'NMS' }), exchangeName({ mic: null, exchange: null })],
    [{ text: 'Paris', code: false }, { text: 'XNEW', code: true }, { text: 'NMS', code: true }, null])
  assert.deepEqual([jobDomainName('market'), jobDomainName('constructor')], [{ text: 'Prices', code: false }, { text: 'constructor', code: true }])
  assert.deepEqual([registryName('legacy_unregistered'), registryName('new'), registryName(null), needName('observational'), needName('new'), readinessName('ready'), readinessName('unknown'), readinessName(null)],
    ['Not registered', null, null, 'Optional', null, 'Ready', null, null])
  assert.deepEqual([suspensionReason({ state: 'known', code: 'provider_unavailable' }), suspensionReason({ state: 'known', code: 'new' }), suspensionReason({ state: 'not_recorded' })], ['Provider unavailable', 'Not recognised', 'Not recorded'])
  assert.deepEqual([validationReason({ state: 'known', code: 'superseded' }), validationReason({ state: 'not_recognised' })], [{ text: 'superseded', code: true }, { text: 'Not recognised', code: false }])
  assert.equal(siteTickerUrl('BRK/B'), 'https://www.vesconte.com/stocks/BRK%2FB')
})

// --- Redirects

const ORIGIN = 'https://backoffice.example'
const go = async (path: string, config = nextConfig) => {
  const response = await respond({ url: ORIGIN + path, nextConfig: config })
  return [response.status, getRedirectUrl(response)?.replace(ORIGIN, '') ?? null]
}
const TICKER_PAGES = ['/market-metrics', '/financial-statements', '/filings', '/earnings-events', '/corporate-actions']

test('the app sends each old page to its new one with a 308', async () => {
  const moved = [['/relationship-map?tab=frontier', '/universe/onboarding?tab=frontier&source=frontier'], ['/relationship-map', '/data/atlas'], ['/data-control', '/universe'], ['/entity-layer', '/data/entities'], ['/data-ops', '/data/jobs'],
    ['/diagnostics', '/operations/system'], ['/contracts', '/operations/system#contract'], ['/research', '/access/private']]
  assert.equal(moved.length, REDIRECTS.length)
  for (const [from, to] of moved) assert.deepEqual(await go(from), [308, to], from)
})

test('the query of an old address goes on, and the choice of the frontier wins over it', async () => {
  for (const [from, to] of [['/relationship-map?tab=coverage', '/data/atlas?tab=coverage'], ['/data-ops?x=1', '/data/jobs?x=1'], ['/data-control?q=MC.PA', '/universe?q=MC.PA'],
    ['/relationship-map?tab=frontier&source=search', '/universe/onboarding?tab=frontier&source=frontier']]) assert.deepEqual(await go(from), [308, to], from)
})

// The address of a page: its folder without the groups in brackets.
const pages = readdirSync('app/(admin)', { recursive: true, encoding: 'utf8' }).filter(file => /(?:^|\/)page\.tsx$/.test(file)).map(file => `/${file.split('/').slice(0, -1).filter(part => !part.startsWith('(')).join('/')}`)

test('a redirect ends in a page that exists, and hides none', async () => {
  for (const { source, destination } of [...REDIRECTS, ...TICKER_REDIRECTS]) assert.ok(pages.includes(destination.replace(/[?#].*/, '')), `${source} goes to ${destination}`)
  for (const { source } of REDIRECTS) assert.ok(!pages.includes(source), source)
  for (const path of ['/production', '/research/x', ...pages.filter(page => !page.includes('['))]) assert.deepEqual(await go(path), [200, null], path)
})

test('the old pages of one ticker stay until their own step', async () => {
  assert.deepEqual(TICKER_REDIRECTS.map(({ source }) => source), TICKER_PAGES)
  for (const page of TICKER_PAGES) {
    assert.ok(pages.includes(page), page)
    assert.deepEqual(await go(page, { redirects: async () => TICKER_REDIRECTS }), [308, '/universe'])
  }
})
