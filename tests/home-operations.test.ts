import assert from 'node:assert/strict'
import { prerender } from 'react-dom/static'
import { afterEach, beforeEach, describe, test, vi } from 'vitest'
import { parseOpsPipelines, SOURCE_KEYS, type OpsPipelines } from '../lib/answers/ops-pipelines'
import { laterToday } from '../lib/home/later'
import { earlierText, nightRows, nightRun, nightWindow } from '../lib/home/night'
import { homeParts, homeProblems } from '../lib/home/problems'
import { everythingIsZero, waitingRows, type WaitingReadings } from '../lib/home/waiting'
import { otherAlarms, stuckNotices } from '../lib/operations/host'
import { listGroups, listOrder, newNotCovered, sourceNotices } from '../lib/operations/list'
import { parseHostState } from '../lib/operations/operational-state'
import { evidenceLines, lastDays, lastSuccess, panelCodes, partialStreak, rowsReturned, unknownRunState, weekdaysText } from '../lib/operations/panel'
import { headline } from '../lib/ops/health'
import type { HistoryCut } from '@/lib/data/history-cuts'
import type { ReadState } from '../lib/ops/read'

// Answers of the backend made up for the tests of Home and Operations.

type Json = Record<string, unknown>
const NOW = '2026-12-22T09:02:00Z' // Tuesday
const SENTINEL = 'SENTINEL-FREE-TEXT'
const NOT_CRITICAL = ['source-files-daily', 'entity-identity-refresh', 'listing-lifecycle-probe', 'event-observations-daily', 'feature-event-observations-daily']

const run = (overrides: Json = {}): Json => ({
  id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', state_type: 'COMPLETED', state_name: 'Completed', expected_start_at: '2026-12-21T18:00:00Z', started_at: '2026-12-21T18:00:00Z', ended_at: '2026-12-21T18:21:00Z',
  url: 'https://prefect.vesconte.com/runs/flow-run/1', ...overrides,
})
const failedRun = (overrides: Json = {}) => run({ state_type: 'FAILED', state_name: 'Failed', started_at: '2026-12-21T23:10:00Z', ended_at: '2026-12-21T23:32:00Z', ...overrides })
const proof = (source: string, kind: string, status: string, value: string | null = null, observed_at: string | null = '2026-12-21T18:21:00Z'): Json => ({ source, kind, status, value, observed_at })

const pipeline = (key: string, run_health_reason: string, { schedule, ...overrides }: Json = {}): Json => ({
  key, label: SENTINEL, owner: 'data-ops', user_loss: SENTINEL, critical: !NOT_CRITICAL.includes(key),
  schedule: { kind: 'cron', times_utc: ['18:00'], weekdays: [1, 2, 3, 4, 5], triggered_by: null, live_state: 'active', matches_registry: true, ...schedule as Json },
  run_health: 'UNKNOWN', run_health_reason, freshness: 'UNKNOWN', freshness_reason: 'no_watermark', evidence_quality: 'COMPLETE', headline: 'UNKNOWN',
  expected_at: '2026-12-21T18:00:00Z', next_expected_at: '2026-12-22T18:00:00Z', last_run: run(), evidence: [], ...overrides,
})
const FAILED = { headline: 'FAILED', last_run: failedRun(), expected_at: '2026-12-21T23:10:00Z' }

const sources = (changed: Json = {}) => SOURCE_KEYS.map(key => ({ key, status: 'ok', observed_at: '2026-12-22T09:01:00Z', error_code: null, ...changed[key] as Json }))
const payload = (pipelines: Json[], overrides: Json = {}): Json => ({
  generated_at: '2026-12-22T09:01:00Z', summary: { headline: 'UNKNOWN' }, host_alarms: [], sources: sources(),
  settled_sessions: [{ mic: 'XPAR', regions: ['eu'], session: '2026-12-21', as_of: '2026-12-21T17:00:00Z' }], pipelines, ...overrides,
})
const answer = (pipelines: Json[], overrides: Json = {}): OpsPipelines => parseOpsPipelines(payload(pipelines, overrides))
const alarm = (certainty: string, overrides: Json = {}) => ({ kind: 'stuck-run', code: 'RUN_PROCESS_ABSENT', certainty, pending: false, observed_at: '2026-12-22T08:57:00Z', ...overrides })

const observed = (data: unknown, overrides: Json = {}): Json => ({ level: 'operational', status: 'observed', code: 'OBSERVED', observed_at: '2026-12-22T08:58:00Z', data, ...overrides })
const unavailable = { level: 'operational', status: 'unavailable', code: 'BACKUP_RECEIPT_UNREADABLE', observed_at: null, data: null }
const BACKUPS = { backup: { result: 'ok', utc: '2026-12-22T02:48:00Z' }, restore: { result: 'ok', utc: '2026-12-06T10:00:00Z' }, restore_matches_backup: true, maintenance: { result: 'ok', utc: null }, repository_within_limit: true }
const OK_ITEMS = [{ kind: 'disk', code: 'OK', utc: NOW, pending: false }, { kind: 'worker-memory', code: 'OK', utc: NOW, pending: false }, { kind: 'stuck-run', code: 'OK', utc: NOW, pending: false }]
function hostPayload({ sections = {}, ...overrides }: Json = {}): Json {
  return { schema: 'finance.operational-state-view.v1', level: 'operational', observed_at: NOW, emitters: [{
    emitter: 'finance-production', generated_at: '2026-12-22T08:58:00Z', fresh: true, ...overrides,
    sections: { backups: observed(BACKUPS), failed_units: observed({ items: [] }), monitor: observed({ state_written_at: NOW, items: OK_ITEMS }), ...sections as Json },
  }] }
}

const now = new Date(NOW)
const ok = <T>(data: T): ReadState<T> => ({ state: 'ok', data })
const problems = (rows: Json[], overrides: Json = {}) => homeProblems(answer(rows, overrides), now)
const quiet = pipeline('release-calendar-daily', 'run_returned_rows')

test('a failure says its effect, since when, whose it is and what clears it', () => {
  const [item] = problems([pipeline('dataops-daily', 'run_failed', FAILED), quiet])
  assert.deepEqual(item, {
    key: 'dataops-daily', mark: 'failed', effect: 'Last night’s source data may be incomplete', subject: 'Nightly sources', failure: 'failed', text: 'after 22 min', since: { at: '2026-12-21T23:32:00Z', served: true },
    elapsed: '9 h 30 min', owner: 'data-ops', clearsWhen: 'A full run completes', causedByPrevious: false, step: { label: 'See the failed run', href: '/operations?selected=dataops-daily' },
  })
})

test('a run that was not seen follows the pipeline that starts it', () => {
  const child = pipeline('feature-build-daily', 'not_triggered_or_not_seen', { owner: 'feature-store', last_run: null, expected_at: '2026-12-21T23:10:00Z', schedule: { kind: 'triggered', triggered_by: 'dataops-daily', times_utc: [], weekdays: [] } })
  const [parent, item] = problems([child, pipeline('dataops-daily', 'run_failed', { ...FAILED, last_run: failedRun({ expected_start_at: '2026-12-21T23:10:00Z' }) })])
  assert.equal(parent.key, 'dataops-daily')
  assert.deepEqual([item.causedByPrevious, item.text, item.step.href, item.clearsWhen, item.since.at], [true, ', no run seen. Nightly sources starts it', '/operations?selected=dataops-daily', 'All three builds for Dec 21 succeed', '2026-12-21T23:32:00Z'])
  const refused = { ...child, evidence: [proof('prefect', 'refused_run', 'FAILED', 'MAINTENANCE_ACTIVE_FLOW')] }
  assert.equal(problems([refused])[0].text, ', a run was refused. Nightly sources starts it')
})

test('what no field gives is not known, and an empty field was not recorded', () => {
  const [inactive] = problems([pipeline('release-calendar-daily', 'schedule_not_active', { last_run: null })])
  assert.deepEqual([inactive.since, inactive.elapsed, inactive.text], [{ at: null, served: false }, null, ', its schedule is not active'])
  const [failed] = problems([pipeline('release-calendar-daily', 'run_failed', { headline: 'FAILED', last_run: failedRun({ ended_at: null }) })])
  assert.deepEqual([failed.since, failed.failure, failed.text], [{ at: null, served: true }, 'failed', ''])
})

test('the alarms of the host stand first and a host that was not read stands last', () => {
  const rows = [pipeline('release-calendar-daily', 'run_failed', FAILED)]
  const alarms = problems(rows, { host_alarms: [alarm('suspected'), alarm('confirmed'), alarm('confirmed', { pending: true })] })
  assert.deepEqual(alarms.map(({ effect, mark, owner, elapsed }) => [effect, mark, owner, elapsed]), [
    ['A run is stuck, pipeline not named', 'stuck', 'infra', 'seen 5 min ago'], ['A run may be stuck', 'stuck_suspected', 'infra', 'seen 5 min ago'], ['The economic calendar may be out of date', 'failed', 'data-ops', '9 h 30 min']])
  assert.deepEqual([alarms[0].step, alarms[0].clearsWhen], [{ label: 'See running runs', href: '/operations/runs?state=running' }, 'The host monitor reports OK'])
  const unread = problems(rows, { sources: sources({ host_monitor: { status: 'unavailable', observed_at: '2026-12-22T08:30:00Z' } }) })
  assert.deepEqual(unread.map(({ effect }) => effect), ['The economic calendar may be out of date', 'Stuck runs are not checked'])
  assert.deepEqual([unread[1].text, unread[1].since], ['could not be read, last read 08:30', { at: null, served: false }])
})

test('a summary that nothing explains is an item, never an empty list', () => {
  assert.deepEqual(problems([quiet]), [])
  assert.deepEqual(problems([quiet], { summary: { headline: 'STUCK' } }).map(({ effect }) => effect), ['A run may be stuck'])
  // Known only from the summary, so no run is said to have failed.
  assert.deepEqual(problems([quiet], { summary: { headline: 'FAILED' } }).map(({ mark, since }) => [mark, since]), [['unknown', { at: null, served: false }]])
  for (const summary of ['STALE', 'A_NEW_WORD']) assert.deepEqual(problems([quiet], { summary: { headline: summary } }).map(({ effect }) => effect), ['Pipeline problem reported, not listed'])
})

test('without Prefect there is one item with the number of pipelines', () => {
  const unread = (key: string) => pipeline(key, 'run_source_unavailable', { last_run: null })
  const items = problems([unread('release-calendar-daily'), unread('macro-daily'), unread('event-observations-daily'), pipeline('fundamentals-daily', 'run_failed', FAILED)])
  assert.deepEqual(items.map(({ effect, text }) => [effect, text]), [['New statements and ratios may be missing', 'after 22 min'], ['Pipelines could not be checked', 'did not answer for 3 pipelines']])
  assert.deepEqual(items[1].step, { label: 'Read again', href: null })
})

test('the parts leave the zeros out and add up with the title', () => {
  const data = answer([quiet, pipeline('dataops-daily', 'run_failed', FAILED), pipeline('event-observations-daily', 'run_cancelled'), pipeline('macro-daily', 'waiting_for_parent')])
  assert.deepEqual(homeParts(data), ['1 ran, freshness not proven', '1 running or waiting', '1 other not verified'])
  assert.deepEqual(homeParts(answer([pipeline('release-calendar-daily', 'run_source_unavailable', { last_run: null }), pipeline('macro-daily', 'run_source_unavailable', { last_run: null, critical: false }), pipeline('event-observations-daily', 'disabled_on_purpose', { headline: 'NOT_DUE', last_run: null, schedule: { live_state: 'inactive' } })])), ['1 off'])
  assert.equal(headline(data.pipelines, data).total, 4)
})

test('the night begins at 18:00, and a new one only after three hours', () => {
  const from = (at: string) => nightWindow(new Date(at)).from
  assert.deepEqual([NOW, '2026-12-22T18:00:00Z', '2026-12-22T20:59:00Z', '2026-12-22T21:00:00Z'].map(from), ['2026-12-21T18:00:00.000Z', '2026-12-21T18:00:00.000Z', '2026-12-21T18:00:00.000Z', '2026-12-22T18:00:00.000Z'])
})

const drawn = (reason: string, overrides: Json = {}, key = 'release-calendar-daily') => { const { state, word } = nightRun(answer([pipeline(key, reason, overrides)]).pipelines[0]); return word ? `${state}: ${word}` : state }
test('only a run with an hour is drawn, and the rest is a word', () => {
  const open = (state_type: string, overrides: Json = {}) => ({ last_run: run({ state_type, state_name: state_type, ended_at: null, ...overrides }) })
  assert.equal(drawn('run_returned_rows'), 'ran')
  assert.equal(drawn('run_failed', FAILED), 'failed: Failed')
  assert.equal(drawn('run_refused', FAILED), 'unverified: Refused')
  assert.equal(drawn('output_not_verified'), 'unverified')
  assert.equal(drawn('run_cancelled', { last_run: run({ state_type: 'CANCELLED' }) }), 'unverified: Cancelled')
  assert.equal(drawn('run_in_progress', open('RUNNING')), 'running')
  assert.equal(drawn('run_in_progress', open('RUNNING', { started_at: null })), 'word_only: Running')
  assert.deepEqual(['PENDING', 'PAUSED', 'CANCELLING', 'NEW'].map(state => drawn('run_in_progress', open(state))), ['word_only: Pending', 'word_only: Paused', 'word_only: Cancelling', 'word_only: Not verified'])
  assert.equal(drawn('no_run_seen_tolerance_undecided', { last_run: null }), 'unseen')
  assert.equal(drawn('no_run_seen_tolerance_undecided', { last_run: null, expected_at: null }), 'word_only: No run seen')
  assert.equal(drawn('no_run_seen_tolerance_undecided', { last_run: null, evidence: [proof('prefect', 'partial_rerun', 'COMPLETED')] }), 'word_only: No run counted')
  assert.equal(drawn('schedule_not_active', { last_run: null }), 'word_only: Schedule not active')
})

test('what ran before the window is said below, and only what ran well', () => {
  const early = { last_run: run({ started_at: '2026-12-21T11:30:00Z', ended_at: '2026-12-21T11:52:00Z' }) }
  const rows = answer([quiet, pipeline('market-daily.apac', 'run_returned_rows', early), pipeline('macro-daily', 'run_failed', { ...FAILED, ...early }), pipeline('event-observations-daily', 'disabled_on_purpose', { headline: 'NOT_DUE', schedule: { kind: 'disabled', live_state: 'inactive' } })]).pipelines
  const night = nightRows(rows, now)
  assert.deepEqual(night.rows.map(({ key }) => key), ['release-calendar-daily', 'macro-daily'])
  assert.equal(night.summary, '1 pipeline since Mon 18:00. 1 last run outside this window: 1 with a problem.')
  assert.equal(earlierText(night.earlier, now), 'Asia prices ran earlier, Mon 11:30.')
  assert.equal(earlierText(Array(4).fill(night.earlier[0]), now), null)
})

test('the pipeline that starts another one comes before it, whatever the order of the answer', () => {
  const child = pipeline('feature-build', 'not_triggered_or_not_seen', { last_run: null, expected_at: '2026-12-21T23:10:00Z', schedule: { kind: 'triggered', triggered_by: 'dataops-daily' } })
  const looped = pipeline('release-calendar-daily', 'run_returned_rows', { schedule: { triggered_by: 'release-calendar-daily' } })
  const rows = answer([child, looped, pipeline('dataops-daily', 'run_failed', FAILED)]).pipelines
  assert.deepEqual(nightRows(rows, now).rows.map(({ key }) => key), ['dataops-daily', 'feature-build', 'release-calendar-daily'])
})

test('the words of the night count since its start only what is in it', () => {
  const said = (rows: Json[], at = now) => nightRows(answer(rows).pipelines, at).summary
  const friday = (reason: string, overrides: Json = {}) => pipeline('release-calendar-daily', reason, { last_run: run({ started_at: '2026-12-18T18:00:00Z', ended_at: '2026-12-18T18:20:00Z', ...overrides }) })
  const monday = new Date('2026-12-21T09:00:00Z')
  assert.equal(said([{ ...friday('run_failed', { state_type: 'FAILED' }), headline: 'FAILED' }, { ...friday('output_not_verified'), key: 'macro-daily' }], monday), '2 last runs outside this window: 1 with a problem.')
  const unread = (key: string) => pipeline(key, 'run_source_unavailable', { last_run: null })
  assert.equal(said([unread('release-calendar-daily'), unread('macro-daily')]), '2 last runs not known.')
  assert.equal(said([quiet, pipeline('macro-daily', 'no_run_seen_tolerance_undecided', { last_run: null }), unread('dataops-daily'), pipeline('earnings-daily', 'run_failed', { ...FAILED, last_run: failedRun({ started_at: null }) })]),
    '2 pipelines since Mon 18:00: 1 without a run seen. 1 last run without a known start. 1 last run not known.')
  // It has a word and no bar, and it began in the window.
  assert.equal(said([pipeline('release-calendar-daily', 'run_in_progress', { last_run: run({ state_type: 'PAUSED', state_name: 'Paused', ended_at: null }) })]), '1 pipeline since Mon 18:00.')
  // The figure cuts this one at its edge.
  assert.equal(said([pipeline('release-calendar-daily', 'run_failed', { ...FAILED, last_run: failedRun({ started_at: '2026-12-21T17:50:00Z', ended_at: '2026-12-21T18:10:00Z' }) })]), '1 pipeline since Mon 18:00: 1 with a problem.')
})

test('later today has the hours that are left, and says when a schedule is not proven', () => {
  const later = (schedule: Json) => laterToday(answer([pipeline('macro-daily', 'run_returned_rows', { schedule })]).pipelines, now).map(({ times, note }) => [times, note])
  assert.deepEqual(later({ times_utc: ['22:45', '06:15', '09:02', '14:45'] }), [[['14:45', '22:45'], null]])
  for (const none of [{ times_utc: ['06:15'] }, { weekdays: [1, 3] }, { kind: 'triggered' }, { kind: 'disabled' }]) assert.deepEqual(later(none), [])
  assert.deepEqual(laterToday(answer([pipeline('macro-daily', 'disabled_on_purpose', { headline: 'NOT_DUE', schedule: { times_utc: ['22:45'], live_state: 'inactive' } })]).pipelines, now), [])
  assert.deepEqual([{ live_state: 'inactive' }, { live_state: 'unknown' }, { matches_registry: false }].map(schedule => later(schedule)[0][1]), ['schedule not active', 'schedule not verified', 'Prefect has other hours'])
  assert.deepEqual(later({ times_utc: ['sometime soon'] }), [[null, null]])
  // Sunday is the seventh day, not the first one.
  assert.equal(laterToday(answer([pipeline('macro-daily', 'run_returned_rows', { schedule: { weekdays: [7] } })]).pipelines, new Date('2026-12-20T09:00:00Z')).length, 1)
})

const USER = '0d3f3c1e-52f3-4a0b-8a51-1f0a6e1d9c20'
const requests = (items: Json[], next_cursor: string | null = null) => ok({ items, next_cursor }) as unknown as WaitingReadings['pending']
const domain = (state = 'healthy') => ({ state, coverageClass: 'required' })
const tickers = (rows: Json[]) => ok({ total: rows.length, summary: { trackedTickers: rows.length }, unavailableDomains: [], rows }) as unknown as WaitingReadings['coverage']
const ticker = (state?: string) => ({ domains: { financialStatements: domain(state), marketMetrics: domain(), earningsEvents: domain(), corporateActions: { ...domain(), coverageClass: 'observational' }, filings: { ...domain(), coverageClass: 'observational' } } })
const grants = (valid_until: string, user_id = USER) => ok({ evaluated_at: NOW, grants: [{ user_id, role_key: 'admin', state: 'active', effective: true, valid_until }], grants_truncated: false }) as unknown as WaitingReadings['roles']
const cuts = (items: HistoryCut[], part: 'truncated' | 'other' | null = null) => ok({ cuts: { state: 'read', data: items, part } }) as unknown as WaitingReadings['quality']
const cut = (symbol: string, changes: Partial<HistoryCut> = {}): HistoryCut => ({ symbol, floor: null, asked: null, plan: { state: 'ready', digest: 'a'.repeat(64) } as HistoryCut['plan'], decision: null, restored: null, repair: 'unknown', malformed: [], ...changes })
const calm: WaitingReadings = { jobs: ok([]), pending: requests([]), suspended: requests([]), coverage: tickers([ticker()]), roles: grants('2027-06-01T00:00:00Z'), quality: cuts([]) }
const waiting = (changed: Partial<WaitingReadings>) => waitingRows({ ...calm, ...changed }, USER, now).map(({ label, value }) => [label, value])

test('a zero that was read has no row, and what was not read has one', () => {
  assert.deepEqual(waiting({}), [])
  const down = { state: 'unavailable' } as const
  assert.deepEqual(waiting({ jobs: down, pending: down, suspended: down, coverage: down, roles: down, quality: down }), [['Cut histories to decide', null], ['Failed repair jobs, 8 days', null], ['Ticker requests', null], ['Suspensions past review', null], ['Tickers with gaps', null], ['Your access ends', null]])
  assert.deepEqual(waiting({ coverage: tickers([ticker('missing'), ticker('unavailable')]) }), [['Tickers with gaps', null]])
  assert.deepEqual(waiting({ roles: grants('2027-01-17T00:00:00Z', '7be1920a-0b1d-4e6f-9a54-6c1d2e3f4a5b') }), [['Your access ends', null]])
})

test('each row has its number', () => {
  const pending = { status: 'pending_validation' }, late = { status: 'suspended', review_by: '2026-12-20T00:00:00Z' }
  assert.deepEqual(waiting({ pending: requests([pending], 'next'), suspended: requests([late, { ...late, review_by: '2027-01-20T00:00:00Z' }]), coverage: tickers([ticker('missing'), ticker()]), roles: grants('2027-01-17T00:00:00Z') }), [
    ['Ticker requests', { count: 1, more: true }], ['Suspensions past review', { count: 1, more: false }], ['Tickers with gaps', { count: 1, more: false }], ['Your access ends', { until: '2027-01-17T00:00:00Z' }]])
  assert.deepEqual(waiting({ suspended: requests([late, { ...late, review_by: null }]) }), [['Suspensions past review', null]])
})

test('a cut history waits only with a ready plan that nobody decided', () => {
  const LABEL = 'Cut histories to decide', rejected = { decision: 'reject', at: NOW, attempt: 1, jobId: 'j', status: 'completed', error: null } as const
  const refused = { state: 'refused', reasons: ['SOURCE_UNAVAILABLE'], checks: {} } as unknown as HistoryCut['plan']
  assert.deepEqual(waiting({ quality: cuts([cut('A', { plan: refused }), cut('B', { decision: rejected }), cut('C', { decision: { ...rejected, decision: 'approve' } }), cut('D', { plan: null })]) }), [])
  assert.deepEqual(waiting({ quality: cuts([cut('A'), cut('B')]) }), [[LABEL, { count: 2, more: false }]])
  assert.deepEqual(waitingRows({ ...calm, quality: cuts([cut('AF.PA')]) }, USER, now).map(({ href }) => href), ['/data?selected=cut~AF.PA'])
  // An older backend has none, and what can't be read may be one.
  for (const quality of [{ state: 'not_served' }, ok({ cuts: { state: 'not_served' } })]) assert.deepEqual(waiting({ quality: quality as WaitingReadings['quality'] }), [])
  for (const quality of [ok({ cuts: { state: 'malformed' } }) as unknown as WaitingReadings['quality'], cuts([cut('A', { plan: null, malformed: ['plan'] })], 'other'), cuts([], 'other')]) assert.deepEqual(waiting({ quality }), [[LABEL, null]])
  assert.deepEqual(waiting({ quality: cuts([cut('A'), cut('B', { malformed: ['decision'] })], 'other') }), [[LABEL, { count: 1, more: true }]])
  assert.deepEqual(waiting({ quality: cuts([cut('A', { plan: refused, malformed: ['floor'] })], 'other') }), [])
})

test('zero in every source is a warning, and one source that failed is not zero', () => {
  const none = { ...calm, coverage: tickers([]) }
  assert.equal(everythingIsZero(none), true)
  assert.equal(everythingIsZero(calm), false)
  assert.equal(everythingIsZero({ ...none, jobs: { state: 'unavailable' } }), false)
})

const row = (key: string, reason: string, overrides: Json = {}, whole: Json = {}) => answer([pipeline(key, reason, overrides)], whole).pipelines[0]

test('the state of the server is read from its own emitter only', () => {
  assert.equal(parseHostState({ emitters: [] }), null)
  assert.equal(parseHostState({ emitters: [{ emitter: 'another' }] }), null)
  const host = parseHostState(hostPayload({ sections: { backups: unavailable } }))!
  assert.deepEqual([host.fresh, host.backups, host.failedUnits.data], [true, { code: 'BACKUP_RECEIPT_UNREADABLE', observedAt: null, data: null }, []])
  for (const wrong of [{}, { emitters: [{ emitter: 'finance-production' }] }, hostPayload({ fresh: 'yes' }), hostPayload({ sections: { failed_units: observed(null) } }), hostPayload({ sections: { monitor: undefined } })]) assert.throws(() => parseHostState(wrong))
})

const alarms = (items: Json[], overrides: Json = {}) => { const read = otherAlarms(parseHostState(hostPayload({ ...overrides, sections: { monitor: observed({ items }) } }))!); return read.state === 'alarm' ? read.kinds : read.state }
test('no alarm needs a fresh reading of each kind', () => {
  const [disk, memory] = OK_ITEMS
  assert.equal(alarms(OK_ITEMS), 'none')
  assert.equal(alarms([disk]), 'not_read')
  assert.equal(alarms([disk, { ...memory, code: 'PRESSURE_OBSERVATION_UNAVAILABLE' }]), 'not_read')
  assert.equal(alarms(OK_ITEMS, { fresh: false }), 'not_read')
  assert.deepEqual(alarms([{ ...disk, code: 'A_NEW_ALARM' }]), ['Disk'])
  assert.equal(alarms([disk, memory, { ...disk, code: 'DISK_LOW', pending: true }]), 'waiting')
  assert.equal(alarms([memory, { ...disk, code: 'DISK_LOW', pending: true }]), 'waiting')
  assert.equal(otherAlarms(parseHostState(hostPayload({ sections: { monitor: unavailable } }))!).state, 'not_read')
})

test('a stuck run is never put on a pipeline, and an old alert does not count', () => {
  const kinds = (overrides: Json) => stuckNotices(answer([pipeline('release-calendar-daily', 'run_returned_rows')], overrides)).map(({ kind }) => kind)
  assert.deepEqual(kinds({}), [])
  assert.deepEqual(kinds({ host_alarms: [alarm('confirmed', { pending: true }), alarm('suspected'), alarm('confirmed')] }), ['confirmed', 'suspected', 'waiting'])
  assert.deepEqual(kinds({ summary: { headline: 'STUCK' } }), ['suspected'])
  assert.deepEqual(kinds({ sources: sources({ host_monitor: { status: 'partial' } }) }), ['not_read'])
})

test('each source that was not read whole has one line', () => {
  const titles = (changed: Json) => sourceNotices(answer([pipeline('release-calendar-daily', 'run_returned_rows')], { sources: sources(changed) }).sources).map(({ title }) => title)
  assert.deepEqual(titles({}), [])
  assert.deepEqual(titles({ prefect: { status: 'unavailable' }, source_runs: { status: 'unavailable', observed_at: null } }), ['Prefect could not be read.', 'Receipts could not be read.'])
  assert.deepEqual(titles({ prefect: { status: 'partial' }, source_runs: { status: 'partial' }, watermarks: { status: 'partial' } }), ['Only part of the last 8 days was read.', 'Only part of the data dates was read.'])
  assert.deepEqual(titles({ feature_builds: { status: 'partial', observed_at: null } }), ['Builds could not be read.'])
  // Its own line says it.
  assert.deepEqual(titles({ host_monitor: { status: 'unavailable' } }), [])
})

test('the list is in the order of Home, then the newest run first', () => {
  const at = (started_at: string | null) => ({ last_run: run({ started_at }) })
  const rows = answer([
    pipeline('macro-daily', 'run_returned_rows', at('2026-12-21T01:00:00Z')), pipeline('release-calendar-daily', 'run_returned_rows', at(null)), pipeline('earnings-daily', 'run_returned_rows', at('2026-12-21T09:00:00Z')),
    pipeline('fundamentals-daily', 'run_failed', FAILED), pipeline('market-daily.eu', 'output_not_verified'), pipeline('dataops-daily', 'run_refused', FAILED),
  ]).pipelines
  assert.deepEqual(listOrder(rows).map(({ key }) => key), ['fundamentals-daily', 'dataops-daily', 'market-daily.eu', 'earnings-daily', 'macro-daily', 'release-calendar-daily'])
  assert.deepEqual(listGroups(rows).map(({ note }) => note), ['1 failed, 1 refused, 1 not verified', 'Running now, or waiting to run', 'Not critical', 'No proof yet that the data is up to date', 'Turned off on purpose'])
})

const receipt = (status: string, value: string | null, kind = 'refresh_rows:fx_rates_daily') => proof('source_runs', kind, status, value)
test('rows are counted only from receipts that ended well', () => {
  const rows = (evidence: Json[], key = 'release-calendar-daily', whole: Json = {}) => { const fact = rowsReturned(row(key, 'run_returned_rows', { evidence }, whole)); return fact.state === 'count' ? fact.count : fact.state }
  assert.equal(rows([receipt('fresh', '17'), receipt('success', '3', 'refresh_rows:other')]), 20)
  assert.equal(rows([receipt('fresh', '0')]), 0)
  for (const wrong of [[], [receipt('running', '0')], [receipt('fresh', null)], [receipt('fresh', '17'), receipt('missing', null)], [receipt('fresh', '17 rows')], [receipt('success', '5', 'orchestration:fx')]]) assert.equal(rows(wrong), 'not_known')
  assert.equal(rows([receipt('fresh', '17')], 'release-calendar-daily', { sources: sources({ source_runs: { status: 'unavailable' } }) }), 'not_known')
  assert.equal(rows([receipt('success', '4210', 'orchestration:calendar')], 'trading-calendar-daily'), 4210)
  const build = proof('feature_builds', 'build:scorecard_daily', 'success', '412')
  assert.deepEqual([rows([build], 'feature-build-daily'), rows([], 'dataops-daily')], ['builds', 'not_measured'])
  // Without a build there is nothing below to send to.
  assert.equal(rows([], 'feature-build-daily', { sources: sources({ feature_builds: { status: 'unavailable', observed_at: null } }) }), 'not_known')
})

const lines = (...evidence: Json[]) => evidenceLines(row('release-calendar-daily', 'run_returned_rows', { evidence }))
test('every kind of evidence has its words', () => {
  const said = (status: string) => lines(receipt(status, null))[0].status
  assert.deepEqual(['success', 'failed_hard', 'partial', 'running', 'missing', 'a_new_one'].map(said), [{ status: 'normal', label: 'Completed' }, { status: 'failed' }, { status: 'partial' }, { status: 'running' }, null, { status: 'unknown' }])
  assert.deepEqual(lines(proof('watermarks', 'watermark_date', 'ok', '2026-12-21'), proof('prefect', 'next_scheduled_run', 'SCHEDULED')), [])
  const [write, orchestration, build, other] = lines(receipt('fresh', '17'), receipt('success', '9', 'orchestration:fx'), proof('feature_builds', 'build:scorecard_daily', 'success', '412'), proof('feature_builds', 'build:a_new_build', 'success', '7'))
  assert.deepEqual([write, orchestration, build, other].map(({ label, rows, code }) => [label, rows, code]), [['Write receipt', null, null], ['Run receipt', null, null], ['Scorecards', 412, null], ['Build', 7, 'a_new_build']])
  const runs = lines(proof('prefect', 'refused_run', 'FAILED', 'MAINTENANCE_ACTIVE_FLOW'), proof('prefect', 'refused_run', 'FAILED', 'SOMETHING_ELSE'), proof('prefect', 'replaced_run', 'CRASHED'), proof('prefect', 'partial_rerun', 'COMPLETED'), proof('prefect', 'unfinished_rerun', 'SCHEDULED'))
  assert.deepEqual(runs.map(({ status, code, codeText }) => [status?.label ?? status?.status, code, codeText]), [['refused', 'MAINTENANCE_ACTIVE_FLOW', null], ['refused', null, 'Unrecognized code'], ['Crashed', null, null], ['Completed', null, null], ['Not verified', null, null]])
  assert.deepEqual(lines(proof('prefect', 'something_new', 'ok'), proof('prefect', 'Something-New', 'ok'), proof('prefect', `${SENTINEL} x`, 'ok')).map(({ sentence, code }) => [sentence, code]), [['Evidence not recognised', 'something_new'], ['Evidence not recognised', null], ['Evidence not recognised', 'unknown']])
})

test('the code that the next step speaks of is there', () => {
  const codes = (reason: string, overrides: Json = {}) => panelCodes(row('release-calendar-daily', reason, overrides)).map(({ label, code, text }) => [label, code, text])
  const refused = proof('prefect', 'refused_run', 'FAILED', 'MAINTENANCE_ACTIVE_FLOW')
  assert.deepEqual(codes('run_refused', { headline: 'FAILED', last_run: run({ refusal_code: 'manual_daily_outside_window' }) }), [['Refusal', 'manual_daily_outside_window', 'The run was outside its window.']])
  assert.deepEqual(codes('MAINTENANCE_ACTIVE_FLOW', { headline: 'FAILED' }), [['Refusal', 'MAINTENANCE_ACTIVE_FLOW', null]])
  assert.deepEqual(codes('run_refused', { headline: 'FAILED' }), [['Refusal', null, 'Code not known']])
  assert.deepEqual(codes('no_run_seen_tolerance_undecided', { last_run: null, evidence: [refused] }), [['Refusal', 'MAINTENANCE_ACTIVE_FLOW', null]])
  assert.deepEqual(codes('a_new_reason'), [['Reason', 'a_new_reason', null], ['State', 'UNKNOWN', null]])
  assert.deepEqual(codes('run_failed', FAILED), [])
  assert.equal(unknownRunState(row('release-calendar-daily', 'run_in_progress', { last_run: run({ state_type: 'RESUMING' }) })), 'RESUMING')
  assert.deepEqual([unknownRunState(row('release-calendar-daily', 'run_in_progress', { last_run: null })), unknownRunState(row('release-calendar-daily', 'run_failed', FAILED))], [null, undefined])
})

const history = (overrides: Json = {}) => ({ history: { last_success_at: '2026-12-18T18:22:00Z', partial_streak: 6, partial_streak_at_least: true, partial_streak_reason: null, window_from: '2026-12-14T09:00:00Z', ...overrides } })
test('a history that is absent, null, zero and cut are four things', () => {
  const streak = (overrides: Json, key = 'release-calendar-daily') => { const read = answer([pipeline(key, 'run_returned_rows', overrides)]).pipelines; const fact = partialStreak(read[0], read); return fact.state === 'text' ? fact.text : fact.state }
  assert.deepEqual([streak({}), streak({ history: null }), streak({ history: null }, 'dataops-daily'), streak(history({ partial_streak: 0, partial_streak_at_least: false })), streak(history())], ['not_served', 'not_known', 'not_measured', 'none', 'At least 6 nights'])
  assert.equal(streak(history({ partial_streak: null, partial_streak_at_least: false, partial_streak_reason: 'latest_outcome_unknown' })), 'not_known')
  assert.equal(streak({ ...history({ partial_streak: 1, partial_streak_at_least: false }), schedule: { times_utc: ['08:00', '20:00'] } }), '1 run')
  assert.deepEqual(lastSuccess(row('release-calendar-daily', 'run_returned_rows', history({ last_success_at: null }))), { state: 'none_since', at: '2026-12-14T09:00:00Z' })
})

test('the last 8 days say when they were not read whole', () => {
  const flow = { name: 'dataops_market_daily/market-daily', runs: 18, failed: 1, crashed: 1, refused: 2, cancelled: 0, awaiting_retry: 0, not_started: 0, start_delay: { max_seconds: 48, latest_seconds: 9, runs_measured: 18 } }
  const days = (overrides: Json, key = 'market-daily.eu') => { const read = answer([pipeline(key, 'run_returned_rows')], overrides); return lastDays(read.pipelines[0], read) }
  const window = { from: '2026-12-14T09:00:00Z', to: NOW, complete: true }
  assert.deepEqual(days({ flows: [flow], window }), { state: 'read', text: '18 runs, 2 failed, 2 refused', delay: 48, allRegions: true })
  assert.deepEqual([{ ...window, complete: false }, null].map(cut => (days({ flows: [flow], window: cut }) as { text: string }).text), Array(2).fill('At least 18 runs, 2 failed, 2 refused'))
  assert.deepEqual([days({}).state, days({ flows: null, window: null }).state, days({ flows: [flow], window }, 'release-calendar-daily').state], ['not_served', 'not_known', 'not_known'])
})

test('a schedule is written in days, and a day that does not exist is not known', () => {
  assert.deepEqual([[1, 2, 3, 4, 5], [7, 6, 5, 4, 3, 2, 1], [1, 3], [6, 7], [], [0, 1]].map(weekdaysText), ['Mon to Fri', 'Every day', 'Mon, Wed', 'Sat, Sun', null, null])
})

test('what the backend does not cover and has no words here is shown by its code', () => {
  assert.deepEqual(newNotCovered({ not_covered: ['alerts', 'host_timers', 'atlas_weekly', 'on_demand_deployments_health', 'a_new_gap'] }), ['a_new_gap'])
  assert.deepEqual(newNotCovered({}), [])
})

// The two pages with their real readers: only the session and the backend are replaced.

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => '/operations', useSearchParams: () => new URLSearchParams(address), unstable_rethrow() {} }))

type Answer = () => Response | Promise<Response>
const PIPELINES = '/v1/admin/ops/pipelines', HOST = '/v1/admin/operational-state'
let address = '', answers: Record<string, Answer>
const json = (body: unknown): Answer => () => Response.json(body)
const status = (code: number, headers?: HeadersInit): Answer => () => Response.json({ detail: SENTINEL }, { status: code, headers })
const ROWS = [
  pipeline('dataops-daily', 'run_failed', { ...FAILED, evidence: [proof('prefect', `${SENTINEL} kind`, 'ok', SENTINEL), proof('source_runs', 'orchestration:daily', 'failed_hard', SENTINEL)] }),
  pipeline('release-calendar-daily', 'run_returned_rows', { evidence: [proof('source_runs', 'refresh_rows:economic_release_calendar', 'fresh', '17')] }), pipeline('macro-daily', 'run_returned_rows', { last_run: run({ state_name: 'Completed' }) }),
]

// Each test loads the whole page again, which is slow on a busy machine.
describe('the two pages', { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date'] })
    vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
    address = ''
    answers = { '/v1/admin/me': json({ user_id: USER, permissions: ['backoffice.access'] }), [PIPELINES]: json(payload(ROWS)), [HOST]: json(hostPayload()), '/v1/admin/tickers/requests': json({ items: [], next_cursor: null }) }
    vi.stubGlobal('fetch', async (url: URL) => (answers[url.pathname] ?? status(503))())
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

  async function html(page: 'home' | 'operations', selected?: string) {
    vi.resetModules()
    if (selected) address = `selected=${selected}`
    const element = page === 'home' ? await (await import('@/app/(admin)/(home)/page')).default() : await (await import('@/app/(admin)/operations/(pipelines)/page')).default({ searchParams: Promise.resolve(selected ? { selected } : {}) })
    const { prelude } = await prerender(element)
    const markup = (await new Response(prelude).text()).replaceAll('<!-- -->', '')
    assert.ok(!markup.includes('SENTINEL'), 'free text reached the page')
    return markup
  }
  const has = (markup: string, ...texts: string[]) => { for (const text of texts) assert.ok(markup.includes(text), `missing: ${text}`) }
  const hasNot = (markup: string, ...texts: string[]) => { for (const text of texts) assert.ok(!markup.includes(text), `unexpected: ${text}`) }

  test('one source that fails leaves the others on Home, and is never a zero', async () => {
    const home = await html('home')
    has(home, '1 pipeline problem', 'Nightly sources', 'Coverage could not be read', 'Repair jobs could not be read', 'Your access could not be read', 'Weekly Atlas could not be read', 'Failed repair jobs, 8 days', 'Restore proven', 'None failed')
    hasNot(home, 'Nothing waiting', 'Every source returned zero')
  })

  test('Home without its pipelines says so in the title and keeps the rest', async () => {
    answers[PIPELINES] = status(503)
    const home = await html('home')
    has(home, '<h1', 'Pipelines not verified', 'Pipelines could not be read', 'Try again', 'Last backup')
    hasNot(home, 'Nothing needs attention', '0 pipeline', 'Nothing else today')
  })

  test('with Prefect down and nothing verified, Home says neither that there is no problem nor that nothing needs attention', async () => {
    const unread = { last_run: null }
    answers[PIPELINES] = json(payload(['release-calendar-daily', 'macro-daily'].map(key => pipeline(key, 'run_source_unavailable', unread)), { sources: sources({ prefect: { status: 'unavailable' } }) }))
    const home = await html('home')
    assert.match(home, /<h1[^>]*>Pipelines not verified<\/h1>/)
    answers[PIPELINES] = json(payload([pipeline('release-calendar-daily', 'run_source_unavailable', { ...unread, critical: false })], { sources: sources({ prefect: { status: 'unavailable' } }) }))
    hasNot(await html('home'), 'Nothing needs attention', 'No known pipeline problems')
    answers[PIPELINES] = json(payload([pipeline('release-calendar-daily', 'run_source_unavailable', unread), pipeline('macro-daily', 'run_returned_rows')]))
    has(await html('home'), 'No known pipeline problems, 1 not verified')
  })

  test('the readings of a pipeline are not complete above a source that was not read', async () => {
    const readings = async (changed: Json) => {
      answers[PIPELINES] = json(payload([pipeline('feature-build-daily', 'run_returned_rows', { evidence_quality: 'COMPLETE', evidence: [proof('feature_builds', 'build:rankings', 'success')] })], { sources: sources(changed) }))
      const words = (await html('operations', 'feature-build-daily')).replace(/<[^>]+>/g, '')
      has(words, 'See the builds below')
      return [/Readings(Complete|Partial)/.exec(words)?.[1], words.includes('Host not read')]
    }
    assert.deepEqual(await readings({}), ['Complete', false])
    assert.deepEqual(await readings({ host_monitor: { status: 'unavailable' } }), ['Partial', true])
  })

  test('the days that an access has left are the ones between the two dates, and the last hour is not zero', async () => {
    const left = async (valid_until: string) => {
      const grant = { id: '5b1e0c3a-2f4d-4c6b-8e7a-1a2b3c4d5e6f', user_id: USER, user_status: 'active', role_key: 'admin', state: 'active', effective: true, valid_from: '2026-07-21T08:00:00Z', valid_until, revoked_at: null }
      answers['/v1/admin/access/roles'] = json({ evaluated_at: NOW, policy_version: 'v1', roles: [], grants: [grant], roles_truncated: false, grants_truncated: false })
      vi.resetModules()
      return (await html('home')).replace(/<[^>]+>/g, '')
    }
    // 25 days and 23 hours.
    has(await left('2027-01-17T08:00:00Z'), 'Jan 17, 2027, 26 d')
    has(await left('2026-12-23T09:01:00Z'), 'Dec 23, 23 h')
    has(await left('2026-12-22T10:30:00Z'), 'Dec 22, 1 h')
    has(await left('2026-12-22T09:59:00Z'), 'Dec 22, 57 min')
  })

  test('a market ran its prices only when its receipt says that rows came', async () => {
    answers[PIPELINES] = json(payload([pipeline('market-daily.apac', 'run_returned_rows'), pipeline('market-daily.eu', 'output_not_verified', { critical: false })]))
    const home = await html('home')
    assert.equal(home.split('Prices ran').length - 1, 1)
  })

  test('Home gives the navigation the counts of what it read', async () => {
    const counts = async () => {
      const { readPipelines } = await import('@/lib/ops/shell-readings'), { navigationCounts } = await import('@/lib/ops/counters')
      const { default: Lead } = await import('@/components/home/Lead'), { ShellData } = await import('@/components/shell/ShellContext')
      const { props } = await Lead({ now: NOW, columns: [null, null, null] }) as unknown as { props: { children: { type: unknown; props: { counts: unknown } }[] } }
      const shell = props.children.find(({ type }) => type === ShellData)
      assert.deepEqual(shell?.props.counts, navigationCounts({ pipelines: await readPipelines() }))
      return shell?.props.counts
    }
    vi.resetModules()
    assert.ok(Object.keys(await counts() as object).length)
  })

  test('a filter without a match has the words of its list', async () => {
    address = 'q=zzz'
    const page = await html('operations')
    has(page, 'No pipeline matches', 'Clear filters')
    hasNot(page, 'Nothing matches these filters')
  })

  test('on the phone the effect of a run that went well is not said as a problem', async () => {
    const page = await html('operations'), before = (words: string) => page.slice(0, page.indexOf(words)).slice(-200)
    assert.match(before('The economic calendar may be out of date</'), /If it fails: <\/span><span [^>]*>$/)
    // This one failed.
    assert.doesNotMatch(before('Last night’s source data may be incomplete</span'), /If it fails/)
  })

  test('a server that sent nothing, or an old reading, never says that nothing failed', async () => {
    answers[HOST] = json({ emitters: [] })
    const none = await html('home')
    has(none, 'No host state received')
    hasNot(none, 'None failed')
    answers[HOST] = json(hostPayload({ fresh: false, generated_at: '2026-12-22T07:40:00Z' }))
    const old = await html('home')
    has(old, 'Host last read at 07:40.')
    hasNot(old, 'None failed')
  })

  test('the panel of each pipeline says what the backend does not serve yet', async () => {
    const page = await html('operations', 'release-calendar-daily')
    has(page, 'Release calendar', 'Rows returned by the source', '17', 'Not on this backend yet', 'Not in this list', 'Weekly Atlas')
  })

  test('the panel compares the hours only of a schedule that is active in Prefect', async () => {
    const inPrefect = async (schedule: Json) => {
      answers[PIPELINES] = json(payload([pipeline('source-files-daily', 'schedule_not_active', { critical: false, last_run: null, schedule })]))
      return /In Prefect(.*?)Owner/.exec((await html('operations', 'source-files-daily')).replace(/<[^>]+>/g, ''))?.[1]
    }
    // The backend says that the hours are not the same also when there are none to compare.
    assert.equal(await inPrefect({ live_state: 'missing', matches_registry: false }), 'Not in Prefect')
    assert.equal(await inPrefect({ live_state: 'inactive', matches_registry: false }), 'Not active')
    assert.equal(await inPrefect({ live_state: 'active', matches_registry: false }), 'Active, Prefect has other hours')
  })

  test('a key that names nothing opens nothing and is said', async () => {
    has(await html('operations', 'no-such-key'), 'No pipeline has that key.')
    hasNot(await html('operations', 'release-calendar-daily'), 'No pipeline has that key.')
  })

  test('each failure of the list has its own words, and the strip below stays', async () => {
    const failures: [Answer, string][] = [[status(503), 'Pipelines could not be read'], [status(403), 'You can’t open this page'], [status(429, { 'Retry-After': '60' }), 'Wait 60 seconds'], [json({ pipelines: [] }), 'The answer could not be read']]
    for (const [answer, words] of failures) {
      answers[PIPELINES] = answer
      const page = await html('operations')
      has(page, words, 'Not in this list')
      hasNot(page, 'No pipelines', 'Needs attention')
    }
  })

  test('a source that was not read has a line, and its values are not known', async () => {
    answers[PIPELINES] = json(payload(ROWS, { sources: sources({ source_runs: { status: 'unavailable', observed_at: null }, host_monitor: { status: 'unavailable', observed_at: null } }) }))
    has(await html('operations'), 'Receipts could not be read.', 'Stuck runs are not checked.')
  })
})
