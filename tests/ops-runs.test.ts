import assert from 'node:assert/strict'
import { test } from 'vitest'
import { UnavailableAnswer } from '../lib/answers/shape'
import { parseTickerRequests } from '../lib/answers/tickers-requests'
import { follow, registryEntry, type FollowRequest } from '../lib/ops/follow'
import type { ReadState } from '../lib/ops/read'
import { parseRuns, runDuration, type Runs } from '../lib/ops/runs'

type Row = Record<string, unknown>
const SENTINEL = 'free text of a person, http://prefect.internal:4200/api'
const REFUSED = 'Flow run encountered an exception: ManualRunRefused: MAINTENANCE_ACTIVE_FLOW'
const READ_AT = '2026-12-22T09:00:00Z'

const run = (id: string, overrides: Row = {}): Row => ({ id, name: 'brave-otter', deploymentName: 'dataops_market_daily/market-daily', state: 'Completed', stateName: 'Completed', stateType: 'COMPLETED',
  startTime: '2026-12-22T09:01:00Z', endTime: '2026-12-22T09:03:00Z', url: `https://prefect.vesconte.com/runs/flow-run/${id}`, ...overrides })
const failed = (id: string, message: string | null, overrides: Row = {}) => run(id, { stateType: 'FAILED', stateName: 'Failed', message, ...overrides })
const overview = (overrides: Row = {}): Row => ({ uiUrl: 'https://prefect.vesconte.com', generatedAt: READ_AT, workPools: [], scheduledRuns: [], recentRuns: [], recentFailures: [], errors: [],
  deployments: [{ name: 'dataops_market_daily/market-daily', id: 'd', workPoolName: null, hasSchedule: true, nextRunAt: null, lastRunState: null, lastRunAt: null, url: null }], ...overrides })
const read = (overrides: Row = {}) => parseRuns(overview(overrides))
const many = (count: number, make: (id: string) => Row) => Array.from({ length: count }, (_, index) => make(`r${index}`))

// --- Runs

const seen = (overrides: Row) => { const { state } = read({ recentRuns: [run('a', overrides)] }).latest!.runs[0]; return [state.status.status, state.status.label, state.filter, state.ended, state.raw] }

test('each state of a run has its word, and one that is not known is never health', () => {
  for (const [state, expected] of [
    [{ stateType: 'COMPLETED' }, ['normal', 'Completed', 'completed', true, null]], [{ stateType: 'FAILED' }, ['failed', 'Failed', 'failed', true, null]], [{ stateType: 'CRASHED' }, ['failed', 'Crashed', 'failed', true, null]],
    [{ stateType: 'CANCELLED' }, ['unknown', 'Cancelled', 'other', true, null]], [{ stateType: 'CANCELLING' }, ['unknown', 'Cancelling', 'other', false, null]], [{ stateType: 'RUNNING' }, ['running', 'Running', 'running', false, null]],
    [{ stateType: 'PENDING' }, ['queued', 'Pending', 'other', false, null]], [{ stateType: 'PAUSED' }, ['unknown', 'Paused', 'other', false, null]],
    [{ stateType: 'SCHEDULED', stateName: 'AwaitingRetry' }, ['queued', 'Waiting to retry', 'other', false, null]], [{ stateType: 'SCHEDULED', stateName: 'Late', startTime: null }, ['unknown', 'Not started', 'other', false, null]],
    [{ stateType: 'SCHEDULED', stateName: 'Resuming' }, ['unknown', 'Not verified', 'other', null, 'SCHEDULED']], [{ stateType: 'NEW' }, ['unknown', 'Not verified', 'other', null, 'NEW']], [{ stateType: null }, ['unknown', 'Not verified', 'other', null, null]],
  ] as const) assert.deepEqual(seen(state), expected, JSON.stringify(state))
})

test('the outcome of the later backend decides over the state', () => {
  for (const [outcome, status, label] of [['refused', 'refused', 'Refused'], ['crashed', 'failed', 'Crashed'], ['awaiting_retry', 'queued', 'Waiting to retry'], ['not_started', 'unknown', 'Not started'], ['unrecognized', 'unknown', 'Not verified']])
    assert.deepEqual(seen({ stateType: 'COMPLETED', outcome }).slice(0, 2), [status, label])
  assert.deepEqual(seen({ stateType: 'FAILED', outcome: null }).slice(0, 2), ['failed', 'Failed'])
  const [refused] = read({ recentRuns: [run('a', { outcome: 'refused', refusalCode: 'manual_daily_outside_window' })] }).latest!.runs
  assert.deepEqual(refused.refusal, { code: 'manual_daily_outside_window', text: 'The run was outside its window.' })
  // Its message could still look like a refusal.
  assert.equal(read({ recentRuns: [failed('a', null, { outcome: 'failed' })], recentFailures: [failed('a', REFUSED, { outcome: 'failed' })] }).latest!.runs[0].state.filter, 'failed')
})

test('before that, only the whole message of a failed run proves a refusal', () => {
  const one = (message: string | null, overrides: Row = {}) => { const { state, refusal } = read({ recentRuns: [run('a', { stateType: 'FAILED', ...overrides })], recentFailures: [failed('a', message, overrides)] }).latest!.runs[0]; return [state.filter, refusal] }
  assert.deepEqual(one(REFUSED), ['refused', { code: 'MAINTENANCE_ACTIVE_FLOW', text: null }])
  assert.deepEqual(one('Flow run encountered an exception: ManualRunRefused: MAINTENANCE_NEW'), ['refused', { code: null, text: 'Unrecognized code' }])
  for (const message of [`${REFUSED} `, `Task failed after: ${REFUSED}`, 'Flow run encountered an exception: RuntimeError: MAINTENANCE_REPAIR_FAILED', SENTINEL, null]) assert.deepEqual(one(message), ['failed', null], String(message))
  assert.deepEqual(one(REFUSED, { stateType: 'CRASHED' }), ['failed', null])
  assert.equal(read({ recentRuns: [failed('a', REFUSED)] }).latest!.runs[0].state.filter, 'failed', 'the message is read only from the failures')
  assert.equal(read({ recentRuns: [failed('a', null)], errors: ['Prefect recent failures unavailable: 500'] }).latest!.runs[0].state.filter, 'failed', 'and without them Prefect decides')
})

test('no message and no error of the backend goes on', () => {
  const runs = read({ recentRuns: [failed('a', SENTINEL)], recentFailures: [failed('a', SENTINEL), failed('b', SENTINEL), failed('c', 'Password')], errors: [`Prefect scheduled runs unavailable: ${SENTINEL}`] })
  assert.ok(!JSON.stringify(runs).includes('free text') && !JSON.stringify(runs).includes('internal') && !JSON.stringify(runs).includes('Password'))
  const later = read({ recentFailures: [failed('a', 'RuntimeError'), failed('b', SENTINEL)], recentRefusals: [] }).earlier!.runs
  assert.deepEqual(later.map(({ errorType }) => errorType), ['RuntimeError', null])
})

test('a run is in one group only, and a list that was cut says so', () => {
  const runs = read({ recentRuns: [failed('a', null)], recentFailures: [failed('a', null), failed('b', null, { startTime: '2026-12-01T00:00:00Z' }), failed('c', null, { startTime: null })],
    recentRefusals: [{ ...run('d', { startTime: '2026-12-10T00:00:00Z' }), refusalCode: 'MAINTENANCE_ACTIVE_FLOW' }] })
  assert.deepEqual([runs.latest!.runs.map(({ id }) => id), runs.earlier!.runs.map(({ id }) => id)], [['a'], ['d', 'b', 'c']])
  assert.deepEqual([runs.earlier!.runs[0].state.filter, runs.earlier!.runs[0].refusal?.code], ['refused', 'MAINTENANCE_ACTIVE_FLOW'])
  const more = (overrides: Row) => { const { latest, earlier } = read(overrides); return [latest!.more, earlier!.more] }
  const plain = (id: string) => run(id), failure = (id: string) => failed(id, null)
  assert.deepEqual([more({ recentRuns: many(49, plain), recentFailures: many(24, failure) }), more({ recentRuns: many(50, plain), recentFailures: many(25, failure) })], [[false, false], [true, true]])
  assert.deepEqual(more({ recentFailures: many(3, failure), recentRefusals: [], recentFailuresTruncated: true }), [false, true])
})

test('a list that was not read is not an empty one', () => {
  assert.deepEqual([read().latest, read().earlier, read().late], [{ runs: [], more: false }, { runs: [], more: false }, undefined])
  assert.equal(read({ errors: ['Prefect recent runs unavailable: x'] }).latest, null)
  assert.equal(read({ errors: ['Prefect recent failures unavailable'], recentRefusals: null, recentFailuresTruncated: null }).earlier, null)
  assert.deepEqual([read({ errors: ['new text'] }).latest, read({ errors: ['new text'] }).earlier], [null, null])
  const part = read({ recentFailures: [failed('a', null)], recentRefusals: null, recentFailuresTruncated: null }).earlier!
  assert.deepEqual([part.runs.length, part.more], [1, true])
  assert.throws(() => read({ deployments: [], errors: ['Prefect deployments unavailable: x'] }), UnavailableAnswer)
  assert.equal(read({ lateRuns: null }).late, null)
  const late = read({ lateRuns: [{ id: 'l', name: 'late', deploymentName: null, expectedStartTime: READ_AT, url: null, outcome: 'not_started' }], lateRunsTruncated: false }).late!
  assert.deepEqual([late.more, late.runs[0].expectedAt, late.runs[0].state.status.label, late.runs[0].flowName], [false, READ_AT, 'Not started', null])
})

test('a run has the name of its flow, and a duration only when it is known', () => {
  const [one] = read({ recentRuns: [run('a')] }).latest!.runs
  assert.deepEqual([one.flow, one.flowName, runDuration(one)], ['market-daily', 'Market prices', { seconds: 120 }])
  const duration = (overrides: Row) => runDuration(read({ recentRuns: [run('a', overrides)] }).latest!.runs[0])
  assert.deepEqual(duration({ stateType: 'RUNNING', endTime: null }), { since: '2026-12-22T09:01:00Z' })
  for (const overrides of [{ stateType: 'CANCELLING', endTime: null }, { stateType: 'NEW' }, { startTime: null }, { endTime: null }, { endTime: '2026-12-22T09:00:00Z' }]) assert.equal(duration(overrides), null)
})

// --- Following an onboarding or a rejection

const KEY = 'ABC|eu|XPAR', BEFORE = '2026-12-20T10:00:00.000001Z', AFTER = '2026-12-22T09:02:00Z'
const item = (status: string, overrides: Row = {}): Row => ({ registry_key: KEY, input_symbol: 'ABC', normalized_symbol: 'ABC.PA', exchange: 'XPAR', exchange_mic: 'XPAR', currency: 'EUR', region: 'eu', instrument_type: 'equity',
  status, validation_status: 'x', promotion_status: 'x', validation_reason: null, last_validated_at: null, updated_at: AFTER, suspension_reason: null, suspended_at: null, review_by: null,
  validation_flow_run_id: null, backfill_flow_run_id: null, onboarding_flow_run_id: null, ...overrides })
const entryOf = (...items: Row[]) => registryEntry({ state: 'ok', data: parseTickerRequests({ items, next_cursor: null }) }, KEY)
const request = (overrides: Partial<FollowRequest> = {}): FollowRequest => ({ action: 'onboard', registryKey: KEY, updatedAt: BEFORE, readAt: READ_AT, runId: 'a', ...overrides })
const ok = (runs: Runs): ReadState<Runs> => ({ state: 'ok', data: runs })
// After the end of the run.
const LATER = '2026-12-22T09:05:00Z'
const COMPLETED = { recentRuns: [run('a')] }
type Case = { runs?: Row; status?: string; entry?: ReturnType<typeof entryOf>; entryReadAt?: string; request?: Partial<FollowRequest> }
const followed = ({ runs = COMPLETED, status = 'active', entryReadAt = LATER, request: overrides, ...given }: Case) => follow({ registryKey: KEY, request: request(overrides), entry: 'entry' in given ? given.entry : entryOf(item(status)), entryReadAt, runs: ok(read(runs)) })
const says = (given: Case) => { const { phase, lines } = followed(given); return [phase, ...lines] }

test('only the registry proves how a completed run ended', () => {
  assert.deepEqual(says({}), ['completed', 'ABC is active.', 'Check its data.'])
  assert.deepEqual(says({ status: 'rejected' }), ['rejected', 'ABC was rejected.'])
  assert.deepEqual(says({ status: 'suspended' }), ['suspended', 'No data was loaded. ABC is suspended.'])
  assert.deepEqual(says({ status: 'pending_validation' }), ['unknown', 'The run ended. ABC is still pending.'])
  assert.deepEqual(says({ entry: null }), ['unknown', 'ABC was not found in the registry.'])
  assert.deepEqual(says({ entry: undefined }), ['unknown', 'The result is not known. Check the ticker.'])
  assert.deepEqual(says({ status: 'new' }), ['unknown', 'The registry state of ABC is not known.'])
  assert.deepEqual(says({ entry: entryOf(item('active', { updated_at: BEFORE })) }), ['not_applied', 'The registry has not changed since the request.', 'ABC is active.'])
  // A change of one microsecond is a change, and so is an entry that did not exist.
  assert.equal(says({ entry: entryOf(item('active', { updated_at: '2026-12-20T10:00:00.000002Z' })) })[0], 'completed')
  assert.equal(says({ request: { updatedAt: null } })[0], 'completed')
})

test('a registry read before the run ended is not the result', () => {
  const NOT_YET = ['unknown', 'The result is not known yet. Read again.']
  const entries = [entryOf(item('rejected', { updated_at: BEFORE })), entryOf(item('pending_validation')), entryOf(item('active')), null]
  for (const entry of entries) for (const entryReadAt of ['2026-12-22T09:02:57Z', '2026-12-22T09:03:00Z']) assert.deepEqual(says({ entry, entryReadAt }), NOT_YET)
  assert.deepEqual(says({ entryReadAt: '2026-12-22T09:03:01Z' })[0], 'completed')
  assert.deepEqual(says({ runs: { recentRuns: [run('a', { endTime: null })] } }), NOT_YET, 'nothing says when it ended')
  assert.deepEqual(says({ runs: { recentFailures: [failed('a', null)] }, entry: entries[0], entryReadAt: AFTER }), ['failed', 'The run failed.', 'The registry state of ABC is not known yet.'])
})

test('a rejection is done only when the entry is rejected', () => {
  const reject = (status: string) => says({ status, request: { action: 'reject' } })
  assert.deepEqual([reject('rejected'), reject('active'), reject('suspended')],
    [['completed', 'ABC was rejected.'], ['not_applied', 'ABC was not changed. It is active.'], ['not_applied', 'ABC was not changed. It is suspended.']])
})

test('the reason is given only for a rejected onboarding', () => {
  const entry = entryOf(item('rejected', { validation_reason: 'market_required_failed:market_daily_empty' }))
  assert.deepEqual(followed({ entry }).reason, { state: 'known', code: 'market_required_failed:market_daily_empty' })
  assert.equal(followed({ entry, request: { action: 'reject' } }).reason, null)
})

test('a run that is not over gives no result', () => {
  const state = (overrides: Row) => says({ runs: { recentRuns: [run('a', overrides)] } })
  assert.deepEqual([state({ stateType: 'RUNNING' }), state({ stateType: 'PENDING' }), state({ stateType: 'SCHEDULED', stateName: 'Late', startTime: null }), state({ stateType: 'PAUSED' }), state({ stateType: 'SCHEDULED', stateName: 'AwaitingRetry' })],
    [['running', 'Running'], ['accepted', 'Scheduled'], ['accepted', 'Scheduled'], ['unknown', 'Paused'], ['accepted', 'Waiting to retry']])
  assert.deepEqual(says({ runs: { lateRuns: [{ id: 'a', name: 'x', deploymentName: null, expectedStartTime: READ_AT, url: null, outcome: 'not_started' }] } }), ['accepted', 'Scheduled'])
  assert.deepEqual(state({ stateType: 'NEW' }), ['unknown', 'ABC is active.', 'Check its data.', 'The state of this run is not known.'])
})

test('a failed run says both things, and a cancelled one is not a success', () => {
  assert.deepEqual(says({ runs: { recentFailures: [failed('a', SENTINEL)] } }), ['failed', 'The run failed.', 'ABC is active.'])
  assert.deepEqual(says({ runs: { recentFailures: [failed('a', null)] }, entry: undefined }), ['failed', 'The run failed.', 'The registry state of ABC is not known yet.'])
  assert.deepEqual(says({ runs: { recentRuns: [run('a', { stateType: 'CANCELLED' })] }, entry: entryOf(item('rejected', { updated_at: BEFORE })) }), ['unknown', 'The run was cancelled.', 'The registry has not changed since the request.', 'ABC is rejected.'])
})

test('a refused run is not a failure, and quoting a code is not a refusal', () => {
  const refused = followed({ runs: { recentFailures: [failed('a', REFUSED)] } })
  assert.deepEqual([refused.phase, refused.refusal], ['refused', { code: 'MAINTENANCE_ACTIVE_FLOW', text: null }])
  assert.equal(followed({ runs: { recentRefusals: [{ ...run('a'), refusalCode: 'NEW' }] } }).refusal?.text, 'Unrecognized code')
  assert.equal(says({ runs: { recentFailures: [failed('a', 'RuntimeError: MAINTENANCE_ACTIVE_FLOW')] } })[0], 'failed')
})

test('without the run, a change is shown and is not the result', () => {
  assert.deepEqual(says({ runs: {} }), ['unknown', 'ABC is active.', 'Check its data.', 'The run is no longer listed.'])
  for (const entry of [entryOf(item('active', { updated_at: BEFORE })), undefined, null]) assert.deepEqual(says({ runs: {}, entry }), ['unknown', 'The result is not known. Check the ticker.'])
  const unread = follow({ registryKey: KEY, request: request(), entry: entryOf(item('active')), entryReadAt: LATER, runs: { state: 'unavailable' } })
  assert.deepEqual([unread.phase, unread.lines.at(-1)], ['unknown', 'Runs could not be read.'])
  assert.equal(followed({ runs: { errors: ['Prefect recent runs unavailable'] } }).lines.at(-1), 'Runs could not be read.')
})

// Every run that waits to start was read.
const LATE = { lateRuns: [], lateRunsTruncated: false, lateRunsFrom: '2026-12-14T09:05:00Z' }
const waiting = (id: string, overrides: Row = {}): Row => ({ id, name: 'another', deploymentName: null, expectedStartTime: '2026-12-22T09:01:00Z', url: null, outcome: 'not_started', ...overrides })

test('a rejection that neither the registry nor the runs have is said, and only when both were read after it', () => {
  const pending = entryOf(item('pending_validation', { updated_at: BEFORE })), rejected = ({ runs = {}, ...overrides }: Case) => says({ runs: { ...LATE, ...runs }, entry: pending, request: { action: 'reject' }, ...overrides })
  const none = ['unknown', 'The registry was read and shows no rejection.'], open = ['unknown', 'The result is not known. Check the ticker.']
  assert.deepEqual([rejected({}), rejected({ request: { action: 'reject', runId: null } })], [none, none])
  assert.deepEqual([rejected({ entryReadAt: READ_AT }), rejected({ entry: undefined }), rejected({ entry: null }), rejected({ entry: entryOf(item('active', { updated_at: BEFORE })) }), rejected({ request: {} }),
    rejected({ runs: { errors: ['Prefect recent runs unavailable'] } }), rejected({ runs: { recentRuns: many(50, id => run(id)) } })], [open, open, open, open, open, open, open])
  assert.deepEqual(rejected({ runs: { recentRuns: many(50, id => run(id, { startTime: READ_AT })) } }), none)
  assert.deepEqual(rejected({ runs: { recentRuns: [run('a', { stateType: 'SCHEDULED', startTime: null })] } }), ['accepted', 'Scheduled'])
})

test('without every run that waits to start, nothing says that a rejection is not on its way', () => {
  const pending = entryOf(item('pending_validation', { updated_at: BEFORE })), NAME = 'remove-abc-eu-xpar'
  const none = ['unknown', 'The registry was read and shows no rejection.'], open = ['unknown', 'The result is not known. Check the ticker.']
  for (const runId of ['a', null]) {
    const rejected = (runs: Row) => says({ runs, entry: pending, request: { action: 'reject', runId } })
    assert.deepEqual(rejected({}), open, 'the backend does not send them')
    assert.deepEqual(rejected({ lateRuns: null, lateRunsTruncated: null, lateRunsFrom: LATE.lateRunsFrom, errors: ['Prefect late runs unavailable'] }), open)
    assert.deepEqual(rejected({ ...LATE, lateRunsTruncated: true, lateRuns: many(50, id => waiting(id)) }), open)
    assert.deepEqual(rejected({ ...LATE, lateRunsTruncated: true, lateRuns: many(50, id => waiting(id, { expectedStartTime: READ_AT })) }), none)
    for (const lateRunsFrom of [null, AFTER]) assert.deepEqual(rejected({ ...LATE, lateRunsFrom }), open, 'the list starts after the request')
    assert.deepEqual(rejected({ ...LATE, lateRunsTruncated: null }), open, 'nothing says that the list is whole')
    // Another rejection of the ticker is still on its way.
    assert.deepEqual(rejected({ ...LATE, lateRuns: [waiting('z', { name: NAME, expectedStartTime: READ_AT })] }), open)
    assert.deepEqual(rejected({ ...LATE, recentRuns: [run('z', { name: NAME, stateType: 'RUNNING', startTime: READ_AT, endTime: null })] }), open)
    assert.deepEqual(rejected({ ...LATE, recentRuns: [run('z', { name: NAME, stateType: 'NEW', startTime: READ_AT })] }), open, 'nor is it known that the other one ended')
    assert.deepEqual(rejected({ ...LATE, recentRuns: [run('z', { name: NAME, startTime: READ_AT })] }), none)
  }
})

test('a request whose answer was lost is found by the name of a run that waits to start', () => {
  const lost = (expectedStartTime: string) => says({ runs: { ...LATE, lateRuns: [waiting('z', { name: 'remove-abc-eu-xpar', expectedStartTime })] }, entry: entryOf(item('pending_validation', { updated_at: BEFORE })), request: { action: 'reject', runId: null } })
  assert.deepEqual([lost('2026-12-22T09:00:01Z'), lost('2026-12-22T08:59:59Z')], [['accepted', 'Scheduled'], ['unknown', 'The result is not known. Check the ticker.']])
})

test('a ticker of a bulk request is found by the name of its run, after the request', () => {
  const named = (name: string, startTime = '2026-12-22T09:01:00Z', action: FollowRequest['action'] = 'onboard') => says({ runs: { recentRuns: [run('z', { name, startTime })] }, status: action === 'onboard' ? 'active' : 'rejected', request: { runId: null, action } })[0]
  assert.deepEqual([named('onboard-abc-eu-xpar'), named('onboard-abc-eu-xpar', READ_AT), named('onboard-abc-eu-xpar2'), named('remove-abc-eu-xpar'), named('remove-abc-eu-xpar', undefined, 'reject')], ['completed', 'unknown', 'unknown', 'unknown', 'completed'])
  assert.equal(says({ runs: { recentRuns: [run('z', { name: 'onboard-abc-eu-xpar' })] } })[0], 'unknown', 'a run with another id is another run')
})

test('a refused scorecard is told apart from the onboarding', () => {
  const scorecard = (name: string, overrides: Row = {}) => followed({ runs: { ...COMPLETED, recentFailures: [failed('s', REFUSED, { name, ...overrides })] } })
  assert.deepEqual([scorecard('scorecard-build-abc.pa-2026-12-22').phase, scorecard('scorecard-build-abc.pa-2026-12-22').scorecardRefusal?.code], ['completed', 'MAINTENANCE_ACTIVE_FLOW'])
  for (const other of [scorecard('scorecard-build-abc.pa-b-2026-12-22'), scorecard('scorecard-build-abc.pa-2026-12-22', { startTime: '2026-12-22T08:00:00Z' })]) assert.equal(other.scorecardRefusal, null)
})

test('without the saved request the state is attributed to nobody', () => {
  const { phase, lines } = follow({ registryKey: KEY, request: null, entry: entryOf(item('rejected')), entryReadAt: LATER, runs: ok(read(COMPLETED)) })
  assert.deepEqual([phase, lines], ['unknown', ['ABC is rejected.']])
})

test('an entry is missing only when the whole registry was read', () => {
  const page = (next_cursor: string | null) => registryEntry({ state: 'ok', data: parseTickerRequests({ items: [item('active', { registry_key: 'ABCD|eu|XPAR' })], next_cursor }) }, KEY)
  assert.deepEqual([page(null), page('next'), registryEntry({ state: 'unavailable' }, KEY)], [null, undefined, undefined])
})
