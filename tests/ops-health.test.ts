import assert from 'node:assert/strict'
import { test } from 'vitest'
import { classify, dataDate, GROUPS, headline, isRunning, nextStep as stepOf, order, otherRuns, readReason, reportedNoRows, statusOf, stepKey, STEPS, type HealthRow } from '../lib/ops/health'
import { REFUSED_REASONS } from '../lib/ops/refusal'

type Run = NonNullable<HealthRow['last_run']>
type Proof = HealthRow['evidence'][number]
type Reading = Parameters<typeof headline>[1]

const AT = '2026-12-22T08:00:00Z'
const run = (overrides: Partial<Run> = {}): Run => ({ state_type: 'RUNNING', state_name: 'Running', started_at: null, ended_at: null, ...overrides })
// The reasons that say the run finished.
const FINISHED = ['run_returned_rows', 'output_not_verified', 'partial_output', 'receipt_ambiguous', 'output_source_unavailable']
const row = (reason: string, headline: string, critical: boolean, overrides: Partial<HealthRow> = {}): HealthRow => ({
  key: 'x', critical, headline, reason, triggered_by: null, expected_at: null, receiptsRead: true, evidence: [], schedule: { live_state: 'inactive' },
  last_run: reason === 'run_in_progress' ? run({ started_at: AT }) : FINISHED.includes(reason) ? run({ state_type: 'COMPLETED' }) : null, ...overrides,
})
// The step of a row that asks for something.
const nextStep = (...input: Parameters<typeof stepOf>) => { const step = stepOf(...input); assert.ok(step, input[0].reason); return step }
const title = (rows: HealthRow[], reading: Partial<Reading> = {}) => headline(rows, { alarms: [], hostRead: true, summary: 'UNKNOWN', allSourcesRead: true, ...reading })

// reason, headline, group and part if critical, group if not
const TABLE = [
  ['run_failed', 'FAILED', 'attention', 'problem', 'attention'], ['receipt_failed', 'FAILED', 'attention', 'problem', 'attention'], ['build_failed', 'FAILED', 'attention', 'problem', 'attention'],
  ['MAINTENANCE_ACTIVE_FLOW', 'UNKNOWN', 'attention', 'refused', 'unverified'], ['MAINTENANCE_ACTIVE_FLOW', 'FAILED', 'attention', 'refused', 'unverified'], ['MAINTENANCE_ACTIVE_FLOW', 'STALE', 'attention', 'problem', 'attention'],
  ['MAINTENANCE_REPAIR_FAILED', 'FAILED', 'attention', 'problem', 'attention'], ['run_refused', 'FAILED', 'attention', 'refused', 'unverified'], ['run_refused', 'UNKNOWN', 'attention', 'refused', 'unverified'],
  ['run_in_progress', 'UNKNOWN', 'progress', null, 'progress'], ['waiting_for_parent', 'UNKNOWN', 'progress', null, 'progress'], ['run_awaiting_retry', 'UNKNOWN', 'progress', null, 'progress'], ['schedule_retired', 'NOT_DUE', 'off', null, 'off'],
  ...['run_cancelled', 'run_cancelling', 'run_not_started', 'run_paused', 'not_triggered_or_not_seen', 'no_run_seen_tolerance_undecided', 'schedule_not_active', 'run_source_unavailable', 'output_source_unavailable', 'receipt_ambiguous', 'partial_output', 'a_code_we_do_not_know']
    .map(reason => [reason, 'UNKNOWN', 'attention', 'unverified', 'unverified'] as const),
  ['output_not_verified', 'UNKNOWN', 'attention', 'unverified', 'ran'], ['run_returned_rows', 'UNKNOWN', 'ran', null, 'ran'], ['run_returned_rows', 'STALE', 'attention', 'problem', 'attention'], ['run_in_progress', 'STALE', 'attention', 'problem', 'attention'],
  ['run_returned_rows', 'HEALTHY', 'ran', null, 'ran'], ['disabled_on_purpose', 'NOT_DUE', 'off', null, 'off'],
] as const
const both = TABLE.flatMap(([reason, name]) => [row(reason, name, true), row(reason, name, false)])

test('every reason has one group', () => {
  for (const [reason, name, group, part, other] of TABLE) {
    assert.deepEqual(classify(row(reason, name, true)), { group, part }, reason)
    assert.equal(classify(row(reason, name, false)).group, other, reason)
  }
})

test('the groups add up to the rows, for every reason, state of the run, headline and weight', () => {
  const states = [null, ...['RUNNING', 'PENDING', 'PAUSED', 'CANCELLING', 'SCHEDULED', 'COMPLETED', 'FAILED', 'NEW'].flatMap(state_type => [run({ state_type }), run({ state_type, started_at: AT })]), ...['running', 'refused', 'unrecognized'].map(outcome => run({ outcome }))]
  const names = ['STUCK', 'FAILED', 'MISSED_RUN', 'FALSE_SUCCESS', 'STALE', 'UNKNOWN', 'NOT_DUE', 'HEALTHY', 'NEW']
  const reasons = [...new Set(TABLE.map(([reason]) => reason))]
  const all = reasons.flatMap(reason => states.flatMap(last_run => names.flatMap(name => [true, false].map(critical => row(reason, name, critical, { last_run })))))
  const sum = (rows: HealthRow[]) => { const { groups } = title(rows); return GROUPS.reduce((total, group) => total + groups[group], 0) }
  assert.equal(sum(all), all.length)
  for (const one of all) {
    assert.equal(sum([one]), 1)
    const { status } = statusOf(one), { group, part } = classify(one)
    assert.equal(status === 'normal', group === 'ran' || group === 'off', JSON.stringify(one))
    assert.equal(status === 'running' || status === 'queued', group === 'progress', JSON.stringify(one))
    assert.equal(part !== null, group === 'attention')
    assert.equal(order([one]).length, group === 'attention' ? 1 : 0)
  }
  const { problems, refused, unverified } = title(both)
  assert.equal(problems + refused + unverified, both.filter(one => classify(one).group === 'attention').length)
})

test('Ran accepts only proof of rows, or a pipeline without a write check', () => {
  for (const one of both) if (one.headline === 'UNKNOWN' && classify(one).group === 'ran') assert.ok(['run_returned_rows', 'output_not_verified'].includes(one.reason))
  assert.equal(classify(row('output_not_verified', 'UNKNOWN', true, { key: 'dataops-daily' })).group, 'ran')
  assert.equal(classify(row('run_failed', 'FAILED', true, { key: 'dataops-daily' })).group, 'attention')
})

// --- The title

const ok = [row('run_returned_rows', 'UNKNOWN', true)]
const alarm = (certainty: string, pending = false) => ({ certainty, pending })

test('a stuck run never reads as no known problems', () => {
  assert.equal(title(ok, { alarms: [alarm('confirmed')], summary: 'STUCK' }).h1, '1 pipeline problem')
  for (const certainty of ['suspected', 'a new word']) assert.equal(title(ok, { alarms: [alarm(certainty)], summary: 'STUCK' }).h1, '1 possible pipeline problem')
  for (const alarms of [[], [alarm('confirmed', true)]]) assert.equal(title(ok, { alarms, summary: 'STUCK' }).h1, '1 possible pipeline problem')
  assert.equal(title(ok, { alarms: [alarm('confirmed', true)] }).h1, 'No known pipeline problems', 'one that waits to be sent does not count')
})

test('the title says what it covers, in the singular and in the plural', () => {
  const failed = (key: string) => row('run_failed', 'FAILED', true, { key })
  assert.equal(title([failed('a')]).h1, '1 pipeline problem')
  assert.equal(title([failed('a'), failed('b'), row('run_refused', 'UNKNOWN', true), row('run_cancelled', 'UNKNOWN', true)], { alarms: [alarm('suspected'), alarm('suspected')] }).h1, '2 pipeline problems, 2 possible pipeline problems, 1 refused, 1 not verified')
})

test('an unread host is not verified, and a bad or unknown summary is never dropped', () => {
  assert.equal(title(ok, { hostRead: false }).h1, 'No known pipeline problems, 1 not verified')
  for (const summary of ['FAILED', 'STALE', 'MISSED_RUN', 'a_new_word']) assert.equal(title(ok, { summary }).h1, 'Pipeline problem reported, not listed', summary)
  assert.equal(title([row('MAINTENANCE_ACTIVE_FLOW', 'FAILED', true)], { summary: 'FAILED' }).h1, 'No known pipeline problems, 1 refused')
  assert.equal(title([row('MAINTENANCE_ACTIVE_FLOW', 'FAILED', true)], { summary: 'STALE' }).h1, 'Pipeline problem reported, not listed, 1 refused')
})

test('no problems needs every source, and HEALTHY everywhere', () => {
  const healthy = [row('run_returned_rows', 'HEALTHY', true), row('disabled_on_purpose', 'NOT_DUE', false)]
  assert.equal(title(healthy, { summary: 'HEALTHY' }).h1, 'No pipeline problems')
  assert.equal(title(healthy, { summary: 'HEALTHY', allSourcesRead: false }).h1, 'No known pipeline problems')
  assert.equal(title([...healthy, ...ok], { summary: 'HEALTHY' }).h1, 'No known pipeline problems')
  // HEALTHY over a reason that does not prove it.
  for (const reason of ['run_failed', 'a_new_code', 'run_in_progress', 'waiting_for_parent', 'partial_output', 'run_refused']) for (const critical of [true, false])
    assert.doesNotMatch(title([...healthy, row(reason, 'HEALTHY', critical)], { summary: 'HEALTHY' }).h1, /^No pipeline problems/, reason)
})

test('without Prefect the pipelines count once, and the groups keep them all', () => {
  const unread = ['a', 'b', 'c'].map(key => row('run_source_unavailable', 'UNKNOWN', true, { key }))
  const answer = title([...unread, row('run_source_unavailable', 'UNKNOWN', false), row('run_source_unavailable', 'STALE', true)], { hostRead: false })
  assert.equal(answer.h1, '1 pipeline problem, 2 not verified')
  assert.deepEqual([answer.unread, answer.groups.attention, answer.groups.unverified, answer.total], [3, 4, 1, 5])
})

test('without one pipeline verified the title does not speak of problems', () => {
  const unread = ['a', 'b', 'c'].map(key => row('run_source_unavailable', 'UNKNOWN', true, { key })), off = row('disabled_on_purpose', 'NOT_DUE', true)
  for (const rows of [[], unread, [...unread, off], [row('run_source_unavailable', 'UNKNOWN', false)]]) for (const hostRead of [true, false]) {
    const { h1, nothingVerified } = title(rows, { hostRead })
    assert.deepEqual([h1, nothingVerified], ['Pipelines not verified', true])
  }
  for (const one of [row('run_returned_rows', 'UNKNOWN', true), row('run_in_progress', 'UNKNOWN', false, { last_run: run({ started_at: AT }) })]) {
    const { h1, nothingVerified } = title([...unread, one])
    assert.deepEqual([h1, nothingVerified], ['No known pipeline problems, 1 not verified', false])
  }
  assert.equal(title([...unread, row('run_refused', 'UNKNOWN', true)]).h1, 'No known pipeline problems, 1 refused, 1 not verified')
  // What is known of a problem is said first, whatever the pipelines say.
  assert.equal(title(unread, { alarms: [alarm('suspected')] }).h1, '1 possible pipeline problem, 1 not verified')
  assert.equal(title(unread, { summary: 'STALE' }).h1, 'Pipeline problem reported, not listed, 1 not verified')
})

// --- The state of a run that has not ended

const { state_type: _, ...stateless } = run()
const STATES: [Run | null, string, string, string, string | null, string, boolean][] = [
  [run({ started_at: AT }), 'running', 'Running', 'progress', null, 'progress', true],
  [run(), 'running', 'Running', 'progress', null, 'progress', false],
  [run({ state_type: 'PENDING' }), 'queued', 'Pending', 'progress', null, 'progress', false],
  [run({ state_type: 'SCHEDULED', state_name: 'AwaitingRetry', started_at: AT }), 'queued', 'Waiting to retry', 'progress', null, 'progress', false],
  [run({ state_type: 'SCHEDULED', state_name: 'Late' }), 'unknown', 'Not started', 'attention', 'unverified', 'unverified', false],
  [run({ state_type: 'SCHEDULED', state_name: 'Scheduled' }), 'unknown', 'Not started', 'attention', 'unverified', 'unverified', false],
  [run({ state_type: 'CANCELLING', started_at: AT }), 'unknown', 'Cancelling', 'attention', 'unverified', 'unverified', false],
  [run({ state_type: 'PAUSED', started_at: AT }), 'unknown', 'Paused', 'attention', 'unverified', 'unverified', false],
  ...[run({ state_type: 'NEW_STATE', started_at: AT }), run({ state_type: 'SCHEDULED', state_name: 'Resuming', started_at: AT }), run({ state_type: 'unknown' }), stateless as Run, run({ state_type: 'COMPLETED' }), run({ state_type: 'toString' }), run({ state_type: 'SCHEDULED', outcome: 'scheduled' }), null]
    .map((last_run): typeof STATES[number] => [last_run, 'unknown', 'Not verified', 'attention', 'unverified', 'unverified', false]),
  // C2: `outcome` wins over `state_type`.
  [run({ outcome: 'running', started_at: AT }), 'running', 'Running', 'progress', null, 'progress', true],
  [run({ state_type: 'PENDING', outcome: 'pending' }), 'queued', 'Pending', 'progress', null, 'progress', false],
  [run({ state_type: 'PAUSED', outcome: 'paused', started_at: AT }), 'unknown', 'Paused', 'attention', 'unverified', 'unverified', false],
  [run({ outcome: 'unrecognized', started_at: AT }), 'unknown', 'Not verified', 'attention', 'unverified', 'unverified', false],
]

test('a run in progress is running only when its own state says so', () => {
  for (const [last_run, status, label, group, part, other, running] of STATES) {
    const one = row('run_in_progress', 'UNKNOWN', true, { last_run }), name = JSON.stringify(last_run)
    assert.deepEqual(statusOf(one), { status, label }, name)
    assert.deepEqual(classify(one), { group, part }, name)
    assert.equal(classify({ ...one, critical: false }).group, other, name)
    assert.equal(isRunning(one), running, name)
    assert.equal(title([one]).h1, part ? 'Pipelines not verified' : 'No known pipeline problems', name)
    assert.equal(order([one]).length, group === 'attention' ? 1 : 0, name)
    assert.equal(classify({ ...one, headline: 'STALE' }).part, 'problem', name)
    assert.equal(statusOf({ ...one, headline: 'STALE' }).label, 'Behind', name)
  }
})

test('a cancelled or paused run says when its state began, or names the start', () => {
  const at = (state_type: string, overrides: Partial<Run> = {}) => row('run_in_progress', 'UNKNOWN', true, { last_run: run({ state_type, started_at: AT, ...overrides }) }), words = { started: '08:00' }
  const step = nextStep(at('CANCELLING'), { words })
  assert.deepEqual([step.line, step.since], ['started 08:00 and is being cancelled', AT])
  assert.equal(nextStep(at('PAUSED'), { words }).line, 'started 08:00 and is paused')
  assert.equal(nextStep(at('PAUSED', { started_at: null })).line, 'is paused')
  const later = nextStep(at('CANCELLING', { state_since: '2026-12-22T08:30:00Z' }), { words })
  assert.deepEqual([later.line, later.since], ['is being cancelled', '2026-12-22T08:30:00Z'])
  const late = { ...at('SCHEDULED', { state_name: 'Late', started_at: null }), expected_at: '2026-12-22T07:30:00Z' }
  assert.equal(nextStep(late, { words: { due: '07:30' } }).line, 'was due 07:30 and has not started')
  assert.deepEqual([nextStep(late).line, nextStep(late).since], ['has not started', late.expected_at])
})

test('a finished run needs a finished state', () => {
  const at = (state_type: string) => row('output_not_verified', 'UNKNOWN', true, { key: 'dataops-daily', last_run: run({ state_type }) })
  assert.equal(statusOf(at('COMPLETED')).label, 'Completed')
  assert.equal(statusOf(at('UNKNOWN')).label, 'Not verified')
  assert.equal(classify(at('UNKNOWN')).group, 'attention')
  assert.doesNotMatch(nextStep(at('UNKNOWN')).line, /finished/)
})

test('a reason that says finished proves nothing without a finished run', () => {
  for (const reason of FINISHED) for (const critical of [true, false]) for (const key of ['x', 'dataops-daily']) {
    for (const last_run of [null, run({ state_type: 'FAILED' }), run({ state_type: 'COMPLETED', outcome: 'crashed' })]) {
      const one = row(reason, 'UNKNOWN', critical, { key, last_run }), name = JSON.stringify(one)
      assert.equal(classify(one).group, critical ? 'attention' : 'unverified', name)
      assert.deepEqual(statusOf(one), { status: 'unknown', label: 'Not verified' }, name)
      assert.doesNotMatch(nextStep(one).line + nextStep(one).pane, /finished/, name)
    }
    assert.equal(readReason(row(reason, 'UNKNOWN', critical, { key, last_run: run({ outcome: 'completed' }) })), reason)
  }
})

test('a headline that is not known is not verified, whatever the reason says', () => {
  for (const reason of ['run_returned_rows', 'output_not_verified', 'run_in_progress', 'waiting_for_parent']) for (const critical of [true, false]) {
    const one = row(reason, 'DEGRADED', critical)
    assert.deepEqual(classify(one), critical ? { group: 'attention', part: 'unverified' } : { group: 'unverified', part: null }, reason)
    assert.deepEqual(statusOf(one), { status: 'unknown', label: 'Not verified' }, reason)
  }
  assert.equal(title([...ok, row('run_returned_rows', 'DEGRADED', true)]).h1, 'No known pipeline problems, 1 not verified')
  assert.equal(classify(row('disabled_on_purpose', 'DEGRADED', true)).group, 'off')
})

test('a name made here is not a code of the backend', () => {
  for (const reason of ['run_pending', 'run_paused', 'run_state_unknown', 'refused', 'no_rows']) assert.equal(readReason(row(reason, 'UNKNOWN', true)), 'unknown')
  for (const reason of ['STALE', 'FAILED', 'toString', 'constructor']) assert.equal(statusOf(row(reason, 'UNKNOWN', true)).label, 'Not verified', reason)
  assert.equal(statusOf(row('new_code', 'UNKNOWN', true)).label, 'Not verified')
  assert.equal(statusOf(row('new_code', 'FAILED', true)).label, 'Failed')
  for (const refusal_code of ['MAINTENANCE_ACTIVE_FLOW', 'manual_daily_outside_window', 'UNRECOGNIZED']) {
    const refused = row('run_refused', 'UNKNOWN', true, { last_run: { ...run({ state_type: 'FAILED', outcome: 'refused' }), refusal_code } as Run })
    assert.equal(stepKey(refused), 'refused')
    assert.deepEqual(statusOf(refused), { status: 'refused', label: 'Refused' })
  }
})

// --- The next step

const receipt = (value: string | null, status = 'fresh', kind = 'refresh_rows:x', source = 'source_runs'): Proof => ({ source, kind, value, status })

test('no rows needs write receipts that all say 0', () => {
  const zero = receipt('0'), proven = (evidence: Proof[], receiptsRead = true) => reportedNoRows({ evidence, receiptsRead })
  for (const evidence of [[zero], [zero, zero], [receipt('0', 'success')]]) assert.equal(proven(evidence), true)
  for (const evidence of [[], [receipt(null)], [receipt('')], [zero, receipt('5')], [zero, receipt(null)], [receipt('0', 'fresh', 'orchestration:x')], [receipt('0', 'fresh', 'refresh_rows:x', 'watermarks')]]) assert.equal(proven(evidence), false, JSON.stringify(evidence))
  assert.equal(proven([zero], false), false)
  const unproven = row('output_not_verified', 'UNKNOWN', true)
  for (const status of ['running', 'unknown', 'partial', 'missing', 'failed', 'stale_within_tolerance']) assert.equal(nextStep({ ...unproven, evidence: [zero, receipt('0', status)] }).line, 'finished, output not verified', status)
  assert.equal(nextStep(unproven).line, 'finished, output not verified')
  assert.equal(nextStep({ ...unproven, evidence: [zero] }).line, 'finished and reported no rows')
  assert.equal(statusOf({ ...unproven, evidence: [zero] }).label, 'Output not verified')
})

test('every row that needs attention has a whole next step, and an unknown reason has the default one', () => {
  for (const one of both) {
    if (classify(one).group !== 'attention') continue
    for (const words of [{}, { parent: 'Nightly sources', duration: '22 min', due: '23:10', data: 'Dec 18', session: 'Dec 21', owner: 'data-ops' }]) {
      const step = nextStep(one, { words })
      for (const text of [step.line, step.action, step.pane]) { assert.ok(text, one.reason); assert.doesNotMatch(text, /[{}]|undefined|null/, one.reason) }
    }
  }
  for (const reason of ['a_code_we_do_not_know', 'refused', 'no_rows', 'STALE', 'toString']) assert.equal(stepKey(row(reason, 'UNKNOWN', true)), 'unknown', reason)
  assert.equal(REFUSED_REASONS.length, 12)
  for (const reason of REFUSED_REASONS) assert.equal(stepKey(row(reason, 'FAILED', true)), 'refused')
  assert.equal(stepKey(row('run_returned_rows', 'STALE', true)), 'STALE')
  for (const [key, step] of STEPS) assert.equal(step.length, 5, key)
})

// Every reason of the contract at 4dbdef4 (app/platform_admin_ops_api.py), those of C2, and the codes of a refusal.
const CONTRACT = ['disabled_on_purpose', 'run_source_unavailable', 'run_failed', 'run_in_progress', 'run_cancelled', 'waiting_for_parent', 'not_triggered_or_not_seen', 'schedule_not_active', 'no_run_seen_tolerance_undecided',
  'output_source_unavailable', 'receipt_ambiguous', 'receipt_failed', 'build_failed', 'partial_output', 'run_returned_rows', 'output_not_verified',
  'run_refused', 'run_awaiting_retry', 'run_cancelling', 'run_not_started', 'schedule_retired', ...REFUSED_REASONS]
const HEADLINES = ['STUCK', 'FAILED', 'MISSED_RUN', 'FALSE_SUCCESS', 'STALE', 'UNKNOWN', 'NOT_DUE', 'HEALTHY', 'NEW']

test('only a reason outside the contract is one not known here, and a quiet row has no next step', () => {
  const states = [undefined, null, ...['RUNNING', 'PENDING', 'PAUSED', 'CANCELLING', 'SCHEDULED', 'COMPLETED', 'FAILED', 'NEW'].map(state_type => run({ state_type }))]
  for (const reason of [...CONTRACT, 'a_new_code']) for (const name of HEADLINES) for (const critical of [true, false]) for (const live_state of ['active', 'inactive', 'unknown']) for (const last_run of states) {
    const one = row(reason, name, critical, { schedule: { live_state }, ...(last_run === undefined ? {} : { last_run }) }), said = JSON.stringify(one), step = stepOf(one)
    assert.equal(step === null, ['progress', 'ran', 'off'].includes(classify(one).group), said)
    assert.equal(stepKey(one) === null, step === null, said)
    if (reason !== 'a_new_code') assert.ok(step?.key !== 'unknown' && !/reason not known|reason this page/.test(`${step?.line} ${step?.pane}`), said)
    else if (step && ['FAILED', 'UNKNOWN', 'NOT_DUE', 'HEALTHY', 'NEW'].includes(name)) assert.equal(step.line, 'gave a reason not known here', said)
  }
  for (const [reason, name] of [['run_in_progress', 'UNKNOWN'], ['waiting_for_parent', 'UNKNOWN'], ['run_awaiting_retry', 'UNKNOWN'], ['run_returned_rows', 'UNKNOWN'], ['disabled_on_purpose', 'NOT_DUE'], ['schedule_retired', 'NOT_DUE']]) assert.equal(stepOf(row(reason, name, true)), null, reason)
  for (const [reason, name] of [['run_returned_rows', 'NEW'], ['waiting_for_parent', 'FAILED']]) assert.equal(nextStep(row(reason, name, true)).line, 'gave a state that its reason does not explain')
})

test('a pipeline that is off, with an active schedule, is not verified', () => {
  for (const critical of [true, false]) {
    const at = (live_state: string, headline = 'NOT_DUE') => row('disabled_on_purpose', headline, critical, { schedule: { live_state } })
    for (const live_state of ['inactive', 'missing', 'unknown']) assert.deepEqual([classify(at(live_state)).group, statusOf(at(live_state)).label], ['off', 'Off'], live_state)
    assert.deepEqual(classify(at('active')), critical ? { group: 'attention', part: 'unverified' } : { group: 'unverified', part: null })
    assert.deepEqual(statusOf(at('active')), { status: 'unknown', label: 'Not verified' })
    assert.equal(nextStep(at('active')).pane, 'The registry says this pipeline is off, but its schedule is active.')
    assert.equal(title([row('run_returned_rows', 'HEALTHY', true), at('active')], { summary: 'HEALTHY' }).h1, critical ? 'No known pipeline problems, 1 not verified' : 'No known pipeline problems')
  }
  for (const reason of ['off_but_active', 'unexplained']) assert.equal(readReason(row(reason, 'UNKNOWN', true)), 'unknown', 'a name made here')
})

test('since is a served time, or it says that nothing serves it', () => {
  const due = '2026-12-21T23:10:00Z', parent = { expected_at: due, last_run: run({ state_type: 'COMPLETED', ended_at: '2026-12-21T23:32:00Z' }) }, words = { parent: 'Nightly sources' }
  const child = row('not_triggered_or_not_seen', 'UNKNOWN', true, { expected_at: due })
  assert.equal(nextStep(child, { parent, words }).since, '2026-12-21T23:32:00Z')
  assert.equal(nextStep(child, { parent: { ...parent, expected_at: '2026-12-18T23:10:00Z' }, words }).since, due)
  assert.equal(nextStep(child, { words }).since, due)
  const failed = nextStep(row('run_failed', 'FAILED', true)), unknown = nextStep(row('new_code', 'UNKNOWN', true))
  assert.deepEqual([failed.since, failed.sinceServed, unknown.since, unknown.sinceServed], [null, true, null, false])
})

test('no run seen is never said when there was a run that did not count', () => {
  const proof = (kind: string): Proof => ({ source: 'prefect', kind, status: 'FAILED', value: kind === 'refused_run' ? 'MAINTENANCE_ACTIVE_FLOW' : null }), words = { parent: 'Nightly sources', due: '23:10' }
  for (const reason of ['not_triggered_or_not_seen', 'no_run_seen_tolerance_undecided']) {
    for (const kinds of [['refused_run'], ['partial_rerun'], ['unfinished_rerun'], ['replaced_run'], ['partial_rerun', 'refused_run']]) for (const given of [words, {}]) {
      const one = row(reason, 'UNKNOWN', true, { evidence: kinds.map(proof) }), { line, pane } = nextStep(one, { words: given })
      assert.doesNotMatch(line + pane, /no run|none was seen|[{}]/i)
      assert.equal(/refused/.test(line) && /a run was refused/i.test(pane), kinds.includes('refused_run'))
      assert.equal(statusOf(one).label, 'No run counted')
      assert.equal(classify(one).group, 'attention')
    }
    for (const evidence of [[], [proof('next_scheduled_run')], [proof('a_new_kind')], [{ ...proof('refused_run'), source: 'other' }]]) {
      const one = row(reason, 'UNKNOWN', true, { evidence })
      assert.equal(otherRuns(evidence), null)
      assert.match(nextStep(one, { words }).line, /^no run seen/)
      assert.equal(statusOf(one).label, 'No run seen')
    }
  }
})

// --- The order

test('the order is parent, child, then by severity, and never drops a row', () => {
  const at = (key: string, reason: string, name: string, overrides: Partial<HealthRow> = {}) => row(reason, name, true, { key, ...overrides })
  const ended = (ended_at: string) => ({ last_run: run({ state_type: 'COMPLETED', ended_at }) })
  const rows = [at('eu', 'output_not_verified', 'UNKNOWN', ended('2026-12-21T18:21:00Z')), at('fund', 'run_failed', 'FAILED', ended('2026-12-22T03:41:00Z')), at('build', 'not_triggered_or_not_seen', 'UNKNOWN', { triggered_by: 'night' }),
    at('night', 'run_failed', 'FAILED', ended('2026-12-21T23:32:00Z')), at('fx', 'run_returned_rows', 'UNKNOWN')]
  assert.deepEqual(order(rows), [{ key: 'night', cause: null }, { key: 'build', cause: 'night' }, { key: 'fund', cause: null }, { key: 'eu', cause: null }])
  const failed = rows.map(one => one.key === 'build' ? { ...one, reason: 'build_failed', headline: 'FAILED' } : one)
  assert.equal(order(failed).find(({ key }) => key === 'build')?.cause, null, 'the cause of another reason is not proven')
  const waits = (key: string, triggered_by: string) => at(key, 'not_triggered_or_not_seen', 'UNKNOWN', { triggered_by })
  assert.equal(order([waits('a', 'b'), waits('b', 'a')]).length, 2)
  assert.equal(order([waits('a', 'a')]).length, 1)
  assert.deepEqual(order([rows[3], waits('b', 'night'), waits('c', 'b')]).map(({ key }) => key), ['night', 'b', 'c'])
  const all = TABLE.map(([reason, name], index) => at(`k${index}`, reason, name))
  assert.equal(order(all).length, all.filter(one => classify(one).group === 'attention').length)
  assert.equal(order([...rows, at('odd', 'new_code', 'FAILED')])[3].key, 'odd', 'an unknown failure stands with the failures')
})

test('the severity order is the one of the specification, then weight, age and key', () => {
  const list = [['STUCK', 'run_failed'], ['FAILED', 'run_failed'], ['FAILED', 'build_failed'], ['FAILED', 'receipt_failed'], ['MISSED_RUN', 'x'], ['FALSE_SUCCESS', 'x'], ['STALE', 'x'], ['UNKNOWN', 'run_refused'], ['UNKNOWN', 'not_triggered_or_not_seen'],
    ['UNKNOWN', 'no_run_seen_tolerance_undecided'], ['UNKNOWN', 'run_not_started'], ['UNKNOWN', 'schedule_not_active'], ['NOT_DUE', 'disabled_on_purpose'], ['UNKNOWN', 'run_cancelled'], ['UNKNOWN', 'run_cancelling'], ['UNKNOWN', 'output_not_verified'], ['UNKNOWN', 'partial_output'],
    ['UNKNOWN', 'receipt_ambiguous'], ['UNKNOWN', 'output_source_unavailable'], ['UNKNOWN', 'run_source_unavailable'], ['NEW', 'run_returned_rows'], ['UNKNOWN', 'new']].map(([name, reason], index) => row(reason, name, true, { key: `k${index}`, schedule: { live_state: 'active' } }))
  assert.deepEqual(order([...list].reverse()).map(({ key }) => key), list.map(({ key }) => key))
  const failed = (key: string, critical: boolean, ended_at: string | null) => row('run_failed', 'FAILED', critical, { key, last_run: run({ state_type: 'FAILED', ended_at }) })
  assert.deepEqual(order([failed('d', false, '2026-12-20T00:00:00Z'), failed('c', true, null), failed('b', true, null), failed('a', true, AT)]).map(({ key }) => key), ['a', 'b', 'c', 'd'])
})

test('a data date that is missing is not one that is not measured', () => {
  const mark = (status: string, value: string | null): Proof[] => [{ source: 'watermarks', kind: 'watermark_date', status, value }]
  const show = (key: string, freshness_reason: string, evidence: Proof[]) => dataDate({ key, freshness_reason, evidence }).show
  assert.equal(show('release-calendar-daily', 'no_watermark', []), 'Not measured')
  for (const [key, reason, evidence] of [['market-daily.eu', 'no_watermark', mark('missing', null)], ['market-daily.eu', 'no_watermark', []], ['market-daily.us', 'source_unavailable', []], ['release-calendar-daily', 'new_reason', []], ['release-calendar-daily', 'no_watermark', mark('missing', null)]] as const) assert.equal(show(key, reason, [...evidence]), 'Not known', key + reason)
  assert.equal(show('macro-daily', 'deadline_undecided', mark('ok', '2026-12-18')), '2026-12-18')
})
