import type { OpsPipelines, PipelineProof, PipelineRow, PipelineRun } from '../answers/ops-pipelines'
import { isRefused } from './refusal'

// What a pipeline may be said to be, in one place for Home, the list, the panel, the
// chart and the navigation. Closed rules: a word that is not known here is never health.

type Run = Pick<PipelineRun, 'state_type' | 'state_name' | 'started_at' | 'ended_at' | 'outcome' | 'state_since'>
type Proof = Pick<PipelineProof, 'source' | 'kind' | 'status' | 'value'>
export type HealthRow = Pick<PipelineRow, 'key' | 'critical' | 'headline' | 'reason' | 'triggered_by' | 'expected_at' | 'receiptsRead'> & { last_run: Run | null; evidence: readonly Proof[]; schedule: Pick<PipelineRow['schedule'], 'live_state'> }

export const GROUPS = ['attention', 'progress', 'unverified', 'ran', 'off'] as const
export type Group = typeof GROUPS[number]
// The piece of the headline that a row counts in.
export type Part = 'problem' | 'refused' | 'unverified'

// Critical pipelines that leave no proof of a write: a completed run is all they can prove.
export const NO_WRITE_CHECK: readonly string[] = ['dataops-daily']

// The backend says `run_in_progress` for a run that is SCHEDULED, PENDING, RUNNING, PAUSED
// or CANCELLING, so the state of the run decides what is said (C2: `outcome`). Everything
// below reads the reason through here. The names made here are not codes of the backend:
// one that is served is not known.
const MADE = ['run_pending', 'run_paused', 'run_state_unknown', 'refused', 'no_rows', 'off_but_active', 'unexplained']
const BY_STATE = new Map([['RUNNING', 'run_in_progress'], ['PENDING', 'run_pending'], ['PAUSED', 'run_paused'], ['CANCELLING', 'run_cancelling'], ['AWAITING_RETRY', 'run_awaiting_retry'], ['NOT_STARTED', 'run_not_started']])

const FINISHED = ['run_returned_rows', 'output_not_verified', 'partial_output', 'receipt_ambiguous', 'output_source_unavailable']

export function readReason({ reason, last_run: run, schedule }: Pick<HealthRow, 'reason' | 'last_run' | 'schedule'>): string {
  const state = String(run?.outcome ?? run?.state_type ?? '').toUpperCase()
  if (MADE.includes(reason)) return 'unknown'
  // The registry says off, and Prefect still starts it: neither is taken as the truth.
  if (reason === 'disabled_on_purpose' && schedule.live_state === 'active') return 'off_but_active'
  if (reason === 'run_in_progress') {
    if (run && state === 'SCHEDULED' && run.outcome == null) {
      if (run.state_name === 'AwaitingRetry') return 'run_awaiting_retry'
      // Resuming, for one, is SCHEDULED after a start.
      return run.started_at ? 'run_state_unknown' : 'run_not_started'
    }
    return BY_STATE.get(state) ?? 'run_state_unknown'
  }
  // These say that the run finished, so without a finished run they are false. The backend
  // also says `output_not_verified` of a run whose state it does not know.
  if (FINISHED.includes(reason) && state !== 'COMPLETED') return 'run_state_unknown'
  return reason
}

// "{duration} so far" and the open bar.
export const isRunning = (row: Pick<HealthRow, 'reason' | 'last_run' | 'schedule'>): boolean => readReason(row) === 'run_in_progress' && Boolean(row.last_run?.started_at)

const BAD = ['STUCK', 'FAILED', 'MISSED_RUN', 'FALSE_SUCCESS', 'STALE']
const NOT_BAD = ['UNKNOWN', 'NOT_DUE', 'HEALTHY']

// Prefect ends a refused run as FAILED, so the refusal wins over that headline, but not
// over STUCK, STALE or the others.
const wasRefused = (row: HealthRow) => isRefused(row.reason) && ['FAILED', 'UNKNOWN'].includes(row.headline)

export function classify(row: HealthRow): { group: Group; part: Part | null } {
  const reason = readReason(row)
  if (['disabled_on_purpose', 'schedule_retired'].includes(reason)) return { group: 'off', part: null }
  if (wasRefused(row)) return row.critical ? { group: 'attention', part: 'refused' } : { group: 'unverified', part: null }
  if (BAD.includes(row.headline)) return { group: 'attention', part: 'problem' }
  const unverified = { group: row.critical ? 'attention' : 'unverified', part: row.critical ? 'unverified' : null } as const
  // A headline that is not known here may be a problem, whatever the reason says.
  if (!NOT_BAD.includes(row.headline)) return unverified
  if (['run_in_progress', 'run_pending', 'run_awaiting_retry', 'waiting_for_parent'].includes(reason)) return { group: 'progress', part: null }
  if (reason === 'run_returned_rows') return { group: 'ran', part: null }
  if (reason === 'output_not_verified' && (!row.critical || NO_WRITE_CHECK.includes(row.key))) return { group: 'ran', part: null }
  // An unknown reason ends here too.
  return unverified
}

// A row that is running, waits, ran or is off asks for nothing.
export const isQuiet = (row: HealthRow): boolean => !['attention', 'unverified'].includes(classify(row).group)

// The mark and the word of a row.
export type HealthStatus =
  | { status: 'normal'; label: 'Completed' | 'Wrote rows' | 'Off' }
  | { status: 'failed' | 'stuck' | 'missed' | 'false_success' | 'stale' | 'unknown' | 'partial' | 'refused' | 'running' | 'queued'; label: string }

const HEADLINES = new Map<string, HealthStatus>([
  ['STUCK', { status: 'stuck', label: 'Stuck' }], ['FAILED', { status: 'failed', label: 'Failed' }], ['MISSED_RUN', { status: 'missed', label: 'Missed run' }],
  ['FALSE_SUCCESS', { status: 'false_success', label: 'No new data' }], ['STALE', { status: 'stale', label: 'Behind' }],
])
const REASONS = new Map<string, HealthStatus>([
  ['run_in_progress', { status: 'running', label: 'Running' }], ['run_pending', { status: 'queued', label: 'Pending' }], ['run_awaiting_retry', { status: 'queued', label: 'Waiting to retry' }],
  ['waiting_for_parent', { status: 'queued', label: 'Waiting for its source' }], ['run_paused', { status: 'unknown', label: 'Paused' }], ['run_cancelling', { status: 'unknown', label: 'Cancelling' }],
  ['run_cancelled', { status: 'unknown', label: 'Cancelled' }], ['run_not_started', { status: 'unknown', label: 'Not started' }], ['not_triggered_or_not_seen', { status: 'unknown', label: 'No run seen' }],
  ['no_run_seen_tolerance_undecided', { status: 'unknown', label: 'No run seen' }], ['schedule_not_active', { status: 'unknown', label: 'Schedule not active' }],
  ['output_not_verified', { status: 'unknown', label: 'Output not verified' }], ['partial_output', { status: 'partial', label: 'Partial' }], ['run_returned_rows', { status: 'normal', label: 'Wrote rows' }],
])

export function statusOf(row: HealthRow): HealthStatus {
  const reason = readReason(row), { group } = classify(row)
  if (group === 'off') return { status: 'normal', label: 'Off' }
  if (wasRefused(row)) return { status: 'refused', label: 'Refused' }
  const bad = HEADLINES.get(row.headline)
  if (bad) return bad
  if (!NOT_BAD.includes(row.headline)) return { status: 'unknown', label: 'Not verified' }
  if (reason === 'output_not_verified' && group === 'ran') return { status: 'normal', label: 'Completed' }
  if (NOT_SEEN.includes(reason) && otherRuns(row.evidence)) return { status: 'unknown', label: 'No run counted' }
  return REASONS.get(reason) ?? { status: 'unknown', label: 'Not verified' }
}

const NOT_SEEN = ['not_triggered_or_not_seen', 'no_run_seen_tolerance_undecided']

// Runs the backend saw and did not count as the one that was due. With one of them, "no
// run was seen" is false.
export function otherRuns(evidence: readonly Proof[]): 'refused' | 'other' | null {
  const kinds = evidence.filter(({ source }) => source === 'prefect').map(({ kind }) => kind)
  if (kinds.includes('refused_run')) return 'refused'
  return kinds.some(kind => ['partial_rerun', 'unfinished_rerun', 'replaced_run'].includes(kind)) ? 'other' : null
}

export type Headline = {
  h1: string
  groups: Record<Group, number>
  total: number
  // The numbers of the title. The navigation shows the same.
  problems: number; suspected: number; refused: number; unverified: number
  // Rows that need attention only because Prefect did not answer. The title counts them as one.
  unread: number
  // The summary is bad, or new, and nothing listed explains it. The title says so in words.
  unexplained: boolean
  // No state of any pipeline is known, and nothing says that there is a problem.
  nothingVerified: boolean
}

// The title of Home. It speaks of pipelines and of runs that are stuck, and of nothing else.
export function headline(rows: readonly HealthRow[], { alarms, hostRead, summary, allSourcesRead }: Pick<OpsPipelines, 'hostRead' | 'summary' | 'allSourcesRead'> & { alarms: readonly Pick<OpsPipelines['alarms'][number], 'certainty' | 'pending'>[] }): Headline {
  const classes = rows.map(classify)
  const inPart = (part: Part) => classes.filter(row => row.part === part).length
  const groups = Object.fromEntries(GROUPS.map(group => [group, classes.filter(row => row.group === group).length])) as Record<Group, number>
  const live = alarms.filter(({ pending }) => !pending), confirmed = live.filter(({ certainty }) => certainty === 'confirmed').length
  // The summary knows more than the list: it is never dropped.
  const unlisted = summary === 'STUCK' && !live.length && !rows.some(row => row.headline === 'STUCK')
  const suspected = unlisted ? 1 : live.length - confirmed
  const unread = rows.filter((row, index) => classes[index].part === 'unverified' && readReason(row) === 'run_source_unavailable').length
  const problems = inPart('problem') + confirmed, refused = inPart('refused')
  const unverified = inPart('unverified') - unread + (unread ? 1 : 0) + (hostRead ? 0 : 1)

  const some = (count: number, words: string) => count ? [`${count} ${words}${count === 1 ? '' : 's'}`] : []
  const parts = [...some(problems, 'pipeline problem'), ...some(suspected, 'possible pipeline problem'), ...(refused ? [`${refused} refused`] : []), ...(unverified ? [`${unverified} not verified`] : [])]
  // A bad summary, or one with a word not known here, that nothing in the list explains.
  const unexplained = !problems && !suspected && !NOT_BAD.includes(summary) && !(summary === 'FAILED' && refused)
  const counts = { groups, total: rows.length, problems, suspected, refused, unverified, unread, unexplained, nothingVerified: false }
  // What is known of a run: it went well, it is in progress or it was refused.
  const verified = groups.ran + groups.progress + refused
  if (!problems && !suspected) {
    const clean = !parts.length && allSourcesRead && rows.length > 0 && rows.every((row, index) => classes[index].group === 'off' || (classes[index].group === 'ran' && row.headline === 'HEALTHY'))
    if (!unexplained && !clean && !verified) return { ...counts, h1: 'Pipelines not verified', nothingVerified: true }
    parts.unshift(unexplained ? 'Pipeline problem reported, not listed' : clean ? 'No pipeline problems' : 'No known pipeline problems')
  }
  return { ...counts, h1: parts.join(', ') }
}

// ---- Next step: one closed table by reason. The values in braces come from the backend.

export type Destination = 'run' | 'runs' | 'parent' | 'reload'
type Since = 'ended_at' | 'started_at' | 'state_since' | 'expected_at' | 'parent' | 'none'
type Step = readonly [line: string, since: Since, action: string, to: Destination, pane: string]

const RUN = 'See the run', RECENT = 'See recent runs'
export const STEPS: ReadonlyMap<string, Step> = new Map<string, Step>([
  ['run_failed', ['failed after {duration}', 'ended_at', 'See the failed run', 'run', 'The run failed. Read it before anyone starts it again.']],
  ['receipt_failed', ['finished, a receipt reports a failure', 'ended_at', RUN, 'run', 'The run finished, but one of its receipts reports a failure.']],
  ['build_failed', ['finished, a build failed', 'ended_at', RUN, 'run', 'The run finished, but one of its builds failed.']],
  ['refused', ['was refused', 'ended_at', RUN, 'run', 'The run was refused. The code is below.']],
  ['output_not_verified', ['finished, output not verified', 'ended_at', RUN, 'run', 'The run finished. Nothing read here proves that it wrote rows.']],
  ['no_rows', ['finished and reported no rows', 'ended_at', RUN, 'run', 'The run finished and its write receipt reports 0 rows.']],
  ['partial_output', ['finished, output is partial', 'ended_at', RUN, 'run', 'The run finished and reported only part of its output.']],
  ['receipt_ambiguous', ['finished, receipts not clear', 'ended_at', RUN, 'run', 'The receipts of this run can’t be told apart from others.']],
  ['output_source_unavailable', ['finished, its output could not be read', 'ended_at', 'Read again', 'reload', 'The run finished. The source that proves its output did not answer.']],
  ['run_cancelled', ['was cancelled', 'ended_at', RUN, 'run', 'The run was cancelled before it finished.']],
  ['run_cancelling', ['is being cancelled', 'state_since', RUN, 'run', 'The run is being cancelled and has not stopped yet.']],
  ['run_paused', ['is paused', 'state_since', RUN, 'run', 'The run is paused and has not finished.']],
  ['run_not_started', ['was due {due} and has not started', 'expected_at', RECENT, 'runs', 'The run is late. Prefect still has it waiting.']],
  ['run_state_unknown', ['has a run in a state not known here', 'none', RUN, 'run', 'The state of this run is not known.']],
  ['not_triggered_or_not_seen', ['no run seen. {parent} starts it', 'parent', 'See {parent}', 'parent', '{parent} starts this pipeline, and no run was seen after it.']],
  ['no_run_seen_tolerance_undecided', ['no run seen, due {due}', 'expected_at', RECENT, 'runs', 'A run was due and none was seen.']],
  ['schedule_not_active', ['its schedule is not active', 'none', RECENT, 'runs', 'Prefect does not report an active schedule. Ask {owner} if this is planned.']],
  ['off_but_active', ['is off in the registry, but its schedule is active', 'none', RECENT, 'runs', 'The registry says this pipeline is off, but its schedule is active.']],
  ['run_source_unavailable', ['could not be checked', 'none', 'Read again', 'reload', 'Prefect did not answer, so the last run is not known.']],
  // These four follow the headline, whatever the reason says.
  ['STUCK', ['is stuck', 'started_at', RUN, 'run', 'The run started and is not moving.']],
  ['MISSED_RUN', ['missed its run, due {due}', 'expected_at', RECENT, 'runs', 'The run did not start in the time allowed.']],
  ['FALSE_SUCCESS', ['finished without new data', 'ended_at', RUN, 'run', 'The run finished, but its data did not move.']],
  // `as_of` of the session is when a run last looked at the calendar, not when the data fell behind.
  ['STALE', ['is behind. Data stops at {data}', 'none', RUN, 'run', 'The newest price is from {data}. The {session} session has closed.']],
  // The reason is known, and it does not ask for attention: the headline does, or is not known.
  ['unexplained', ['gave a state that its reason does not explain', 'none', RECENT, 'runs', 'The backend gave a state that its reason does not explain.']],
  ['unknown', ['gave a reason not known here', 'none', RECENT, 'runs', 'The backend gave a reason this page does not know. The code is below.']],
])

// The same two entries when there was a run that did not count: the lines and the texts of
// the panel, first for a pipeline that another one starts and then for one with a schedule.
const NOT_COUNTED = {
  refused: { lines: ['a run was refused. {parent} starts it', 'a run was refused, due {due}'],
    panes: ['{parent} starts this pipeline. A run was refused. The code is below.', 'A run was due, and a run was refused. The code is below.'] },
  other: { lines: ['a run was seen but not counted. {parent} starts it', 'a run was seen but not counted, due {due}'],
    panes: ['{parent} starts this pipeline. A run was seen, but it does not count as this one.', 'A run was due. A run was seen, but it does not count as this one.'] },
}

// "Reported no rows" needs its own proof: write receipts that were read, that ended well
// and that all say 0. The orchestration receipt says 0 even when rows were written.
export function reportedNoRows({ evidence, receiptsRead }: Pick<HealthRow, 'evidence' | 'receiptsRead'>): boolean {
  const written = evidence.filter(({ source, kind }) => source === 'source_runs' && kind.startsWith('refresh_rows:'))
  return receiptsRead && written.length > 0 && written.every(({ status, value }) => ['fresh', 'success'].includes(status) && /^0+$/.test(value ?? ''))
}

// The entry of the table for a row. Null when the row asks for nothing.
export function stepKey(row: HealthRow): string | null {
  if (isQuiet(row)) return null
  const reason = readReason(row)
  if (wasRefused(row)) return 'refused'
  if (['STUCK', 'MISSED_RUN', 'FALSE_SUCCESS', 'STALE'].includes(row.headline)) return row.headline
  if (reason === 'output_not_verified' && reportedNoRows(row)) return 'no_rows'
  // A headline is not a reason.
  if (STEPS.has(reason) && !HEADLINES.has(reason)) return reason
  return REASONS.has(reason) || isRefused(reason) ? 'unexplained' : 'unknown'
}

type Parent = Pick<HealthRow, 'expected_at' | 'last_run'> | null

function sinceOf(row: HealthRow, since: Since, parent: Parent): string | null {
  if (since === 'none') return null
  if (since === 'expected_at') return row.expected_at
  // The end of the parent only when that run is the one this row waited for.
  if (since === 'parent') return parent?.last_run?.ended_at && parent.expected_at === row.expected_at ? parent.last_run.ended_at : row.expected_at
  // An older backend does not say when the state began: the line then names the start.
  if (since === 'state_since') return row.last_run?.state_since ?? row.last_run?.started_at ?? null
  return row.last_run?.[since] ?? null
}

// The values already written. One that is missing takes its clause out of the sentence.
export type StepWords = { duration?: string | null; parent?: string | null; due?: string | null; data?: string | null; session?: string | null; started?: string | null; owner?: string | null }
export type NextStep = {
  key: string
  // What follows the name of the pipeline.
  line: string
  // Null when it was not recorded. `sinceServed` false: nothing serves it for this reason.
  since: string | null; sinceServed: boolean
  action: string; to: Destination
  // The sentence of the panel.
  pane: string
}

export function nextStep(row: HealthRow, { parent = null, words = {} }: { parent?: Parent; words?: StepWords } = {}): NextStep | null {
  let key = stepKey(row)
  if (key === null) return null
  if (key === 'not_triggered_or_not_seen' && !words.parent) key = 'no_run_seen_tolerance_undecided'
  const [text, since, action, to, sentence] = STEPS.get(key)!
  let line = text, pane = sentence
  const other = NOT_SEEN.includes(key) ? otherRuns(row.evidence) : null
  if (other) {
    const index = NOT_SEEN.indexOf(key)
    line = NOT_COUNTED[other].lines[index]
    pane = NOT_COUNTED[other].panes[index]
  }
  if (since === 'state_since' && !row.last_run?.state_since && words.started) line = `started {started} and ${line}`
  return { key, line: fill(line, words), since: sinceOf(row, since, parent), sinceServed: since !== 'none', action: fill(action, words), to, pane: fill(pane, words) }
}

const CLAUSES = [['duration', / after \{duration\}/, ''], ['due', /, due \{due\}|was due \{due\} and /, ''], ['data', /\. Data stops at \{data\}/, ''], ['owner', /\{owner\}/, 'the owner']] as const

function fill(text: string, words: StepWords): string {
  if (text.includes('{session}') && (!words.data || !words.session)) return 'The data is older than the last closed session.'
  const known = CLAUSES.reduce((sentence, [word, clause, instead]) => words[word] ? sentence : sentence.replace(clause, instead), text)
  return known.replace(/\{(\w+)\}/g, (match, word: keyof StepWords) => words[word] ?? match)
}

// ---- The order of what needs attention. The alarms of the host stand before all of it.

const RANK = ['STUCK', 'run_failed', 'build_failed', 'receipt_failed', 'MISSED_RUN', 'FALSE_SUCCESS', 'STALE', 'refused', 'not_triggered_or_not_seen', 'no_run_seen_tolerance_undecided', 'run_not_started',
  'schedule_not_active', 'off_but_active', 'run_cancelled', 'run_cancelling', 'run_paused', 'no_rows', 'output_not_verified', 'partial_output', 'receipt_ambiguous', 'output_source_unavailable', 'run_source_unavailable',
  'run_state_unknown', 'unexplained', 'unknown']

// `cause` is the row right above, when it should have started this one.
export function order(rows: readonly HealthRow[]): { key: string; cause: string | null }[] {
  const all = new Map(rows.map(row => [row.key, row]))
  // A failure that its reason does not explain stands with the failures.
  const rank = (row: HealthRow) => {
    const key = stepKey(row) ?? 'unknown'
    return row.headline === 'FAILED' && ['unexplained', 'unknown'].includes(key) ? 1 : RANK.indexOf(key)
  }
  const time = (row: HealthRow) => {
    const since = nextStep(row, { parent: all.get(row.triggered_by ?? '') ?? null, words: { parent: 'x' } })?.since
    return since ? Date.parse(since) : Infinity
  }
  const compare = (a: HealthRow, b: HealthRow) => rank(a) - rank(b) || Number(b.critical) - Number(a.critical) || (time(a) === time(b) ? 0 : time(a) - time(b)) || (a.key < b.key ? -1 : 1)
  const list = rows.filter(row => classify(row).group === 'attention').sort(compare)
  // Only a run that was never seen joins the parent: for other reasons the cause is not proven.
  const parentOf = (row: HealthRow) => stepKey(row) === 'not_triggered_or_not_seen' && row.triggered_by !== row.key && list.some(({ key }) => key === row.triggered_by) ? row.triggered_by : null
  const sorted = list.filter(row => !parentOf(row)).flatMap(row => [{ key: row.key, cause: null as string | null }, ...list.filter(child => parentOf(child) === row.key).map(child => ({ key: child.key, cause: row.key }))])
  // A loop, or a chain, in the registry never hides a row.
  return [...sorted, ...list.filter(row => !sorted.some(({ key }) => key === row.key)).map(({ key }) => ({ key, cause: null }))]
}

// ---- The data date. A mark that is expected and missing is not known. Only a pipeline
// without a mark is not measured.

export const HAS_WATERMARK: readonly string[] = ['market-daily.apac', 'market-daily.eu', 'market-daily.us', 'macro-daily']

export type DataDate = { kind: 'date'; show: string } | { kind: 'quiet'; show: 'Not measured' } | { kind: 'missing'; show: 'Not known' }

export function dataDate({ key, evidence, freshness_reason }: Pick<PipelineRow, 'key' | 'freshness_reason'> & { evidence: readonly Proof[] }): DataDate {
  const mark = evidence.find(({ kind }) => kind === 'watermark_date')
  if (mark?.status === 'ok' && mark.value) return { kind: 'date', show: mark.value }
  return !mark && freshness_reason === 'no_watermark' && !HAS_WATERMARK.includes(key) ? { kind: 'quiet', show: 'Not measured' } : { kind: 'missing', show: 'Not known' }
}
