import assert from 'node:assert/strict'
import { test } from 'vitest'
import { parseAccessRoles } from '../lib/answers/access-roles'
import { parseCoverage } from '../lib/answers/data-control-coverage'
import { parseOpsPipelines, SOURCE_KEYS } from '../lib/answers/ops-pipelines'
import { parsePrefectOverview } from '../lib/answers/prefect-overview'
import { MalformedAnswer, UnavailableAnswer } from '../lib/answers/shape'
import { parseTickerIndex } from '../lib/answers/tickers-index'
import { parseTickerRequests, validationCode } from '../lib/answers/tickers-requests'

// The answers have the shapes of the backend's OpenAPI. SENTINEL stands for free text.

type Row = Record<string, unknown>
const SENTINEL = 'free text of a person, http://prefect.internal:4200/api'
const NOW = '2026-12-22T09:00:00Z'
const ID = '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b'
const without = (value: Row, key: string) => Object.fromEntries(Object.entries(value).filter(([name]) => name !== key))
const malformed = (read: () => unknown, message?: string) => assert.throws(read, MalformedAnswer, message)
const hides = (value: unknown) => assert.ok(!JSON.stringify(value).includes(SENTINEL), 'free text got through')

// --- ops/pipelines

const run = { id: ID, state_type: 'COMPLETED', state_name: 'Completed', expected_start_at: '2026-12-21T22:30:00Z', started_at: '2026-12-21T22:30:04.120000Z', ended_at: '2026-12-21T22:40:00Z',
  url: `https://prefect.vesconte.com/runs/flow-run/${ID}` }
const pipeline = (overrides: Row = {}): Row => ({
  key: 'market-daily.us', label: SENTINEL, owner: 'data-ops', user_loss: SENTINEL, critical: true,
  schedule: { kind: 'cron', times_utc: ['22:30'], weekdays: [1, 2, 3, 4, 5], triggered_by: null, live_state: 'active', matches_registry: true },
  run_health: 'HEALTHY_UPDATED', run_health_reason: 'run_returned_rows', freshness: 'UNKNOWN', freshness_reason: 'watermark_is_global_max', evidence_quality: 'COMPLETE', headline: 'UNKNOWN',
  expected_at: '2026-12-21T22:30:00Z', next_expected_at: '2026-12-22T22:30:00Z', last_run: run,
  evidence: [{ source: 'source_runs', kind: 'refresh_rows:source_cache.market_price_daily', status: 'fresh', value: '700', observed_at: '2026-12-21T22:32:00Z' },
    { source: 'prefect', kind: 'refused_run', status: 'FAILED', value: 'MAINTENANCE_ACTIVE_FLOW', observed_at: '2026-12-22T01:00:00Z' }],
  ...overrides,
})
const pipelines = (overrides: Row = {}): Row => ({
  generated_at: NOW, contract_status: 'draft', failed_state_is_proposal: true, registry_version: '1', registry_sources: [{ repository: 'finance-data-ops', commit: 'abc' }],
  summary: { headline: 'UNKNOWN', counts: { UNKNOWN: 1 } }, host_alarms: [{ kind: 'stuck-run', code: 'RUN_HEARTBEAT_ABSENT', certainty: 'suspected', observed_at: NOW, pending: false }],
  sources: SOURCE_KEYS.map(key => ({ key, status: 'ok', observed_at: NOW, error_code: null })),
  settled_sessions: [{ mic: 'XNYS', regions: ['us'], session: '2026-12-18', as_of: '2026-12-19T09:00:00Z' }, { mic: 'XNAS', regions: ['us'], session: '2026-12-21', as_of: '2026-12-22T01:00:00Z' },
    { mic: 'XPAR', regions: ['eu'], session: '2026-12-22', as_of: NOW }],
  pipelines: [pipeline()], ...overrides,
})

test('the pipelines keep what the rules read, and none of the Portuguese text', () => {
  const answer = parseOpsPipelines(pipelines())
  hides(answer)
  const [row] = answer.pipelines
  assert.deepEqual([row.key, row.reason, row.headline, row.triggered_by], ['market-daily.us', 'run_returned_rows', 'UNKNOWN', null])
  assert.deepEqual([row.last_run?.state_type, row.last_run?.url, row.evidence[0].value, row.evidence[1].value], ['COMPLETED', run.url, '700', 'MAINTENANCE_ACTIVE_FLOW'])
  assert.deepEqual([answer.summary, answer.hostRead, answer.receiptsRead, answer.allSourcesRead, answer.alarms[0].certainty], ['UNKNOWN', true, true, true, 'suspected'])
})

test('an incomplete registry is malformed, and never a shorter list', () => {
  malformed(() => parseOpsPipelines(pipelines({ pipelines: [] })))
  malformed(() => parseOpsPipelines(pipelines({ pipelines: [pipeline(), pipeline()] })))
  for (const key of ['key', 'critical', 'headline', 'run_health_reason', 'schedule']) malformed(() => parseOpsPipelines(pipelines({ pipelines: [pipeline(), without(pipeline({ key: 'other' }), key)] })), key)
  malformed(() => parseOpsPipelines(pipelines({ pipelines: [pipeline({ schedule: without(pipeline().schedule as Row, 'kind') })] })))
  for (const payload of [null, [], {}, 'x', pipelines({ summary: null }), pipelines({ generated_at: '2026-12-22' }), pipelines({ host_alarms: null })]) malformed(() => parseOpsPipelines(payload))
})

test('a word not known here goes on as it is, and text does not', () => {
  const answer = parseOpsPipelines(pipelines({ summary: { headline: 'NEW_WORD' }, pipelines: [pipeline({ headline: 'NEW_WORD', run_health_reason: 'new_reason', freshness: SENTINEL,
    last_run: { ...run, state_type: 'NEW', state_name: SENTINEL, url: 'http://prefect.internal:4200/runs/1' }, evidence: [{ source: 'new', kind: 'new', status: 'new', value: SENTINEL, observed_at: null }] })] }))
  hides(answer)
  const [row] = answer.pipelines
  assert.deepEqual([answer.summary, row.headline, row.reason, row.freshness, row.last_run?.state_type, row.last_run?.state_name, row.last_run?.url, row.evidence[0].value],
    ['NEW_WORD', 'NEW_WORD', 'new_reason', 'unknown', 'NEW', 'unknown', null, null])
})

test('a source that is absent, partial or in a new state was not read whole', () => {
  const sources = pipelines().sources as Row[]
  for (const key of SOURCE_KEYS) {
    const answer = parseOpsPipelines(pipelines({ sources: sources.filter(source => source.key !== key) }))
    assert.equal(answer.allSourcesRead, false, key)
    assert.deepEqual(answer.sources[key], { status: 'unavailable', observed_at: null, error_code: null })
  }
  for (const status of ['partial', 'unavailable', 'other']) {
    const answer = parseOpsPipelines(pipelines({ sources: sources.map(source => ({ ...source, status, error_code: 'timeout' })) }))
    assert.deepEqual([answer.hostRead, answer.receiptsRead, answer.allSourcesRead], [false, false, false])
    assert.equal(answer.settled_sessions === null, status !== 'partial', 'an unread list is not an empty one')
  }
})

test('the research source is optional, and says nothing about the pipelines', () => {
  const sources = pipelines().sources as Row[]
  assert.equal(parseOpsPipelines(pipelines()).sources.research_dataset, undefined)
  const answer = parseOpsPipelines(pipelines({ sources: [...sources, { key: 'research_dataset', status: 'unavailable', observed_at: null, error_code: 'timeout' }] }))
  assert.deepEqual(answer.sources.research_dataset, { status: 'unavailable', observed_at: null, error_code: 'timeout' })
  assert.equal(answer.allSourcesRead, true)
})

test('the later fields are undefined when absent, and null when the backend could not tell', () => {
  const before = parseOpsPipelines(pipelines())
  assert.deepEqual([before.window, before.flows, before.research_publication, before.not_covered, before.pipelines[0].history, before.pipelines[0].last_run?.outcome], Array(6).fill(undefined))
  const unread = parseOpsPipelines(pipelines({ window: null, flows: null, pipelines: [pipeline({ history: null })] }))
  assert.deepEqual([unread.window, unread.flows, unread.pipelines[0].history], [null, null, null])
  const history = { last_success_at: null, partial_streak: null, partial_streak_at_least: false, partial_streak_reason: 'latest_outcome_unknown', window_from: '2026-12-14T09:00:00Z' }
  const flow = { name: 'scorecard-daily/scorecard-daily', runs: 3, failed: 0, crashed: 0, refused: 2, cancelled: 0, awaiting_retry: 0, not_started: 0, start_delay: null }
  const extra = { window: { from: '2026-12-14T09:00:00Z', to: NOW, complete: false }, flows: [flow], research_publication: { status: 'none_recorded', cutoff: null, first_published_at: null }, not_covered: ['atlas_weekly'] }
  const after = parseOpsPipelines(pipelines({ ...extra, pipelines: [pipeline({ history, last_run: { ...run, outcome: 'refused', refusal_code: 'MAINTENANCE_ACTIVE_FLOW', state_since: NOW } })] }))
  assert.deepEqual({ window: after.window, flows: after.flows, research_publication: after.research_publication, not_covered: after.not_covered }, extra)
  assert.deepEqual(after.pipelines[0].history, history)
  assert.deepEqual([after.pipelines[0].last_run?.outcome, after.pipelines[0].last_run?.refusal_code, after.pipelines[0].last_run?.state_since], ['refused', 'MAINTENANCE_ACTIVE_FLOW', NOW])
})

// --- ops/prefect/overview

const flowRun = { id: ID, name: 'brave-otter', deploymentName: 'market-daily/market-daily', state: 'Failed', stateName: 'Failed', stateType: 'FAILED', startTime: '2026-12-21T22:30:00.1Z', endTime: null,
  url: `https://prefect.vesconte.com/runs/flow-run/${ID}` }
const deployment = { name: 'market-daily/market-daily', displayName: 'Market daily', id: ID, workPoolName: null, hasSchedule: true, nextRunAt: NOW, lastRunState: 'Failed', lastRunAt: null, url: 'https://prefect.vesconte.com/deployments/deployment/1' }
const overview = (overrides: Row = {}): Row => ({ uiUrl: 'https://prefect.vesconte.com', generatedAt: '2026-12-22T09:00:00.123456+00:00', workPools: [{ name: 'finance', type: 'process', status: 'READY', isPaused: false, url: null }],
  deployments: [deployment], scheduledRuns: [], recentRuns: [flowRun], recentFailures: [{ ...flowRun, message: SENTINEL }], errors: [], ...overrides })

test('the overview keeps the message of a failure for the server, and no text of errors', () => {
  const answer = parsePrefectOverview(overview({ errors: [`Prefect scheduled runs unavailable: ${SENTINEL}`] }))
  assert.equal(answer.recentFailures?.[0].message, SENTINEL)
  hides({ ...answer, recentFailures: null })
  assert.deepEqual([answer.uiUrl, answer.recentRuns?.[0].url, answer.recentRuns?.[0].stateType], ['https://prefect.vesconte.com/', flowRun.url, 'FAILED'])
})

test('without Prefect or its deployments nothing was read', () => {
  for (const error of [`Prefect API unavailable at ${SENTINEL}`, `Prefect deployments unavailable: ${SENTINEL}`])
    assert.throws(() => parsePrefectOverview(overview({ deployments: [], recentRuns: [], recentFailures: [], errors: [error] })), UnavailableAnswer)
})

test('a list that was not read is null, and only a proven one is empty', () => {
  const read = (errors: string[], overrides: Row = {}) => {
    const { recentRuns, recentFailures, workPools } = parsePrefectOverview(overview({ recentRuns: [], recentFailures: [], workPools: [], errors, ...overrides }))
    return [recentRuns, recentFailures, workPools]
  }
  assert.deepEqual(read([]), [[], [], []])
  assert.deepEqual(read(['Prefect recent runs unavailable: x']), [null, [], []])
  assert.deepEqual(read(['Prefect recent failures unavailable']), [[], null, []])
  assert.deepEqual(read(['Prefect work pools unavailable: x']), [[], [], null])
  assert.deepEqual(read(['Expected Prefect deployment not found: release-calendar-daily/release-calendar-daily', 'Prefect last runs unavailable for some deployments']), [[], [], []])
  assert.deepEqual(read(['Prefect late runs unavailable']), [[], [], []], '`lateRuns` says it itself')
  assert.deepEqual(read(['something new']), [null, null, null])
  assert.deepEqual(read([`Expected Prefect deployment not found: ${SENTINEL}`]), [null, null, null])
  assert.deepEqual(read([], { deployments: [] }), [null, null, []], 'the backend asks for the runs by deployment')
  assert.equal(parsePrefectOverview(overview({ errors: ['something new'] })).recentRuns?.length, 1)
  assert.deepEqual(parsePrefectOverview(overview({ errors: ['Expected Prefect deployment not found: release-calendar-daily/release-calendar-daily'] })).missingDeployments, ['release-calendar-daily/release-calendar-daily'])
})

test('the later lists of the overview are undefined, null or read', () => {
  const before = parsePrefectOverview(overview())
  assert.ok(!('nextRunAt' in before.deployments[0] || 'lastRunAt' in before.deployments[0]), 'a null there may be a reading that failed')
  assert.deepEqual([before.lateRuns, before.recentRefusals, before.lateRunsTruncated, before.recentFailuresTruncated, before.recentRuns?.[0].outcome, before.deployments[0].lastRunStatus], Array(6).fill(undefined))
  const unread = parsePrefectOverview(overview({ lateRuns: null, recentRefusals: null, lateRunsTruncated: null, recentFailuresTruncated: null }))
  assert.deepEqual([unread.lateRuns, unread.recentRefusals, unread.lateRunsTruncated, unread.recentFailuresTruncated], [null, null, null, null])
  const refusal = { id: ID, name: 'x', deploymentName: null, refusalCode: 'MAINTENANCE_ACTIVE_FLOW', startTime: NOW, endTime: NOW, url: flowRun.url }
  const after = parsePrefectOverview(overview({ lateRuns: [{ id: ID, name: 'x', deploymentName: null, expectedStartTime: NOW, outcome: 'not_started', url: null }], recentRefusals: [refusal],
    deployments: [{ ...deployment, lastRunOutcome: null, lastRunRefusalCode: null, lastRunStatus: 'unavailable' }], recentRuns: [{ ...flowRun, outcome: 'refused', refusalCode: 'UNRECOGNIZED' }] }))
  assert.deepEqual(after.recentRefusals, [refusal])
  assert.deepEqual([after.lateRuns?.[0].outcome, after.deployments[0].lastRunStatus, after.deployments[0].lastRunOutcome, after.recentRuns?.[0].outcome], ['not_started', 'unavailable', null, 'refused'])
  for (const payload of [null, {}, overview({ recentRuns: null }), overview({ errors: null }), overview({ recentRuns: [{ name: 'x' }] })]) malformed(() => parsePrefectOverview(payload))
})

// --- data-control/coverage

const domain = (state: string, recordCount = 3) => ({ state, coverageClass: 'required', recordCount, latestKnownAt: '2026-12-01T00:00:00', latestIngestedAt: null, sources: ['sec'] })
const domains = { financialStatements: domain('healthy'), marketMetrics: domain('missing', 0), earningsEvents: domain('unavailable', 0), corporateActions: domain('candidate_only'), filings: domain('new_state', 0) }
const coverage = (overrides: Row = {}): Row => ({ available: true, reason: null, total: 1, summary: { trackedTickers: 1, coreHealthy: 0, coreMissing: 0, coreUnavailable: 1, unavailableDomains: ['earningsEvents'] },
  rows: [{ symbol: 'SPY', readinessState: null, coreStatus: 'unavailable', missingCoreDomains: [], unavailableCoreDomains: ['earningsEvents'], observedDomains: 2, domains }], ...overrides })

test('a domain that was not read has no count, and a read one keeps its zero', () => {
  const [row] = parseCoverage(coverage()).rows
  assert.deepEqual(Object.entries(row.domains).map(([key, { state, recordCount }]) => [key, state, recordCount]), [['financialStatements', 'healthy', 3], ['marketMetrics', 'missing', 0],
    ['earningsEvents', 'unavailable', null], ['corporateActions', 'candidate_only', 3], ['filings', 'new_state', null]])
  assert.deepEqual([row.readinessState, row.domains.filings.latestKnownAt], [null, '2026-12-01T00:00:00'])
})

test('a coverage the backend could not read is unavailable, never zero tickers', () => {
  assert.throws(() => parseCoverage({ available: false, reason: SENTINEL, total: 0, summary: {}, rows: [] }), UnavailableAnswer)
  const [row] = coverage().rows as Row[]
  for (const payload of [null, {}, coverage({ available: undefined }), coverage({ summary: {} }), coverage({ rows: [{ ...row, symbol: '' }] }), coverage({ rows: [{ ...row, domains: without(domains, 'filings') }] })])
    malformed(() => parseCoverage(payload))
})

// --- tickers/requests

const request = (overrides: Row = {}): Row => ({ registry_key: 'ABC|eu|XPAR', input_symbol: 'ABC', normalized_symbol: 'ABC.PA', exchange: '', exchange_mic: 'XPAR', currency: null, region: 'eu', instrument_type: 'equity',
  status: 'suspended', validation_status: 'validated_full', promotion_status: 'validated_full', validation_reason: '', last_validated_at: null, updated_at: NOW,
  suspension_reason: 'provider_unavailable', suspended_at: NOW, review_by: '2026-12-20T00:00:00Z', validation_flow_run_id: ID, backfill_flow_run_id: null, onboarding_flow_run_id: null, ...overrides })

test('only the reasons on the list go on', () => {
  const read = (overrides: Row) => parseTickerRequests({ items: [request(overrides)], next_cursor: null }).items[0]
  assert.deepEqual(read({}).validation_reason, { state: 'not_recorded' })
  assert.deepEqual(read({}).suspension_reason, { state: 'known', code: 'provider_unavailable' })
  assert.deepEqual(read({ suspension_reason: null }).suspension_reason, { state: 'not_recorded' })
  assert.deepEqual(read({ validation_reason: 'removed_by_request' }).validation_reason, { state: 'known', code: 'removed_by_request' })
  for (const text of [SENTINEL, `removed_by_request ${SENTINEL}`, 'unrecognized']) {
    const item = read({ validation_reason: text, suspension_reason: text })
    hides(item)
    assert.deepEqual([item.validation_reason, item.suspension_reason], [{ state: 'not_recognised' }, { state: 'not_recognised' }])
  }
})

test('a validation reason is cut where the text of an exception begins', () => {
  for (const [stored, code] of [['all_domains_supported', 'all_domains_supported'], ['no_materialized_data/provider_failed', 'no_materialized_data/provider_failed'], [`superseded_by:GOOG ${SENTINEL}`, 'superseded'],
    ['superseded', 'superseded'], ['validation_flow_state_crashed', 'validation_flow_state_crashed'], ['backfill_flow_state_timedout', 'backfill_flow_state_timedout'], [`validation_flow_state_${SENTINEL}`, null],
    ['market_required_failed:market_daily_empty', 'market_required_failed:market_daily_empty'], ['fundamentals:fundamentals_empty,earnings:earnings_empty', 'fundamentals:fundamentals_empty,earnings:earnings_empty'],
    [`market_required_failed:market_daily_error:${SENTINEL}`, 'market_required_failed:market_daily_error'], ['market_failed:market_daily_error', 'market_failed:market_daily_error'],
    [`fundamentals:fundamentals_empty,earnings:earnings_error:a, ${SENTINEL}`, 'fundamentals:fundamentals_empty,earnings:earnings_error'],
    ['market_required_failed:latest_quotes_publish_unsafe_missing_price,change', 'market_required_failed:latest_quotes_publish_unsafe'],
    [`fundamentals:fundamentals_empty,${SENTINEL}`, null], ['fundamentals:fundamentals_empty,', null], [`market_failed:market_daily_empty ${SENTINEL}`, null], [`removed_by_request\n${SENTINEL}`, null], ['', null]] as const)
    assert.equal(validationCode(stored), code, stored)
})

test('a page of requests keeps its cursor and says when a field is not served', () => {
  const page = parseTickerRequests({ items: [request()], next_cursor: 'abc' })
  assert.deepEqual([page.next_cursor, page.evaluated_at, page.items[0].review_overdue, page.items[0].exchange, page.items[0].currency], ['abc', undefined, undefined, null, null])
  const later = parseTickerRequests({ items: [request({ review_overdue: true }), request({ status: 'active', review_overdue: null })], next_cursor: null, evaluated_at: NOW })
  assert.deepEqual([later.evaluated_at, ...later.items.map(item => item.review_overdue)], [NOW, true, null])
  assert.deepEqual(parseTickerRequests({ items: [], next_cursor: null }).items, [])
  for (const payload of [null, {}, { items: null, next_cursor: null }, { items: [] }, { items: [without(request(), 'status')], next_cursor: null }, { items: [request({ updated_at: null })], next_cursor: null }])
    malformed(() => parseTickerRequests(payload))
})

// --- access/roles

const role = { key: 'reader', version: '1', created_at: NOW, kind: 'administrator', permissions: ['backoffice.access'], effective: false, ignored_reason: 'digest_mismatch', unknown_permissions: [] }
const grant = { id: ID, user_id: ID, role_key: 'reader', user_status: 'active', valid_from: NOW, valid_until: '2027-01-22T09:00:00Z', revoked_at: null, state: 'active', effective: true }
const roles = (overrides: Row = {}): Row => ({ evaluated_at: NOW, policy_version: '1', roles: [role], grants: [grant], roles_truncated: false, grants_truncated: true, ...overrides })

test('the roles are exact, and a new word is not guessed', () => {
  const answer = parseAccessRoles(roles())
  assert.deepEqual(answer.roles, [{ ...role, missing_backoffice_access: undefined }])
  assert.deepEqual(answer.grants, [{ ...grant, administers: undefined }])
  assert.equal(answer.grants_truncated, true)
  const later = parseAccessRoles(roles({ roles: [{ ...role, missing_backoffice_access: true }], grants: [{ ...grant, administers: false }] }))
  assert.deepEqual([later.roles[0].missing_backoffice_access, later.grants[0].administers], [true, false])
  for (const overrides of [{ roles: [{ ...role, kind: 'other' }] }, { roles: [{ ...role, ignored_reason: 'other' }] }, { grants: [{ ...grant, state: 'other' }] }, { grants: [{ ...grant, user_status: 'other' }] },
    { grants: [{ ...grant, valid_until: '2027-01-22' }] }, { grants_truncated: undefined }, { grants: null }]) malformed(() => parseAccessRoles(roles(overrides)), JSON.stringify(overrides))
})

// --- instruments/index

test('a ticker of the index has a name only when it is not its symbol', () => {
  const index = parseTickerIndex({ generatedAt: NOW, version: 'v', items: [{ id: 'ABC', kind: 'unclassified', name: 'ABC', hasSignals: false }, { id: 'SPY', kind: 'fund', line: 'ETF', name: 'SPDR S&P 500', hasSignals: true, lifecycle_state: 'suspended', sibling_symbols: ['SPY.DE'] }] })
  assert.deepEqual(index.items.map(item => [item.name, item.exchangeMic, item.lifecycle_state, item.sibling_symbols]), [[null, null, null, []], ['SPDR S&P 500', null, 'suspended', ['SPY.DE']]])
  for (const payload of [null, {}, { generatedAt: NOW, version: 'v', items: [{ name: 'x', hasSignals: true }] }]) malformed(() => parseTickerIndex(payload))
})

test('the tickers of the index are its listings, never another kind of instrument', () => {
  const items = [{ id: 'ABC', kind: 'company', name: 'ABC Holdings', hasSignals: false }, { id: 'currency:euro', kind: 'currency', slug: 'euro', name: 'Euro', aliases: ['EUR'] }]
  assert.deepEqual(parseTickerIndex({ generatedAt: NOW, version: 'v', items }).items.map(item => item.symbol), ['ABC'])
})
