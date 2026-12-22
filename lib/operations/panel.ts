import type { FlowRuns, OpsPipelines, PipelineProof, PipelineRow } from '../answers/ops-pipelines'
import { otherRuns, readReason, stepKey } from '../ops/health'
import { deploymentOf, flowOf, WITHOUT_WRITE_CHECK } from '../ops/pipelines'
import { describeRefusal, isRefused, type Refusal } from '../ops/refusal'
import { readRuns } from '../ops/runs'
import type { StatusView } from '../ui/status'

// The facts of the panel of a pipeline, apart from how they are drawn.

export const NOT_SERVED = 'Not on this backend yet'

const isNumber = (value: string | null): value is string => value !== null && /^\d{1,15}$/.test(value)
const ENDED_WELL = ['fresh', 'success']

// ---- Rows

export type RowsFact = { state: 'count'; count: number } | { state: 'builds' } | { state: 'not_measured' } | { state: 'not_known' }

export function rowsReturned(row: PipelineRow): RowsFact {
  if (row.key === 'feature-build-daily') return { state: row.evidence.some(({ kind }) => kind.startsWith('build:')) ? 'builds' : 'not_known' }
  // The only pipeline whose number is in the receipt of the run.
  const prefix = row.key === 'trading-calendar-daily' ? 'orchestration:' : 'refresh_rows:'
  const receipts = row.evidence.filter(({ source, kind }) => source === 'source_runs' && kind.startsWith(prefix))
  if (!receipts.length && WITHOUT_WRITE_CHECK.includes(row.key)) return { state: 'not_measured' }
  const proven = row.receiptsRead && receipts.length > 0 && receipts.every(({ status, value }) => ENDED_WELL.includes(status) && isNumber(value))
  return proven ? { state: 'count', count: receipts.reduce((sum, { value }) => sum + Number(value), 0) } : { state: 'not_known' }
}

// ---- Evidence

// `status` null: not recorded. `code` goes in Mono. `sentence`: a run that did not count.
export type EvidenceLine = { key: string; label: string; status: StatusView | null; rows: number | null; code: string | null; codeText: string | null; at: string | null; sentence: string | null }

const RECEIPTS = new Map<string, StatusView | null>([
  ['fresh', { status: 'normal', label: 'Completed' }], ['success', { status: 'normal', label: 'Completed' }], ['failed', { status: 'failed' }], ['failed_hard', { status: 'failed' }], ['failed_retrying', { status: 'failed' }],
  ['partial', { status: 'partial' }], ['running', { status: 'running' }], ['missing', null],
])
const BUILDS = new Map([['build:technical_features_daily', 'Technicals'], ['build:scorecard_daily', 'Scorecards'], ['build:ticker_page_summary', 'Ticker pages']])
const OTHER_RUNS = new Map([
  ['refused_run', 'A run was refused.'], ['replaced_run', 'An earlier run was replaced by this one.'], ['partial_rerun', 'Another run was seen. It does not count as this one.'],
  ['unfinished_rerun', 'A rerun with the same settings has not completed. It does not replace this run.'],
])
// Already in Data and in Next run.
const ELSEWHERE = ['watermark_date', 'next_scheduled_run']

// The state of a run has one reader, the one of the list of runs. The hour stands for the start:
// without the name of the state, SCHEDULED does not say that the run never began.
function runStatus({ status, observed_at }: PipelineProof): StatusView {
  const run = { id: 'evidence', name: 'evidence', deploymentName: null, stateType: status, stateName: null, expectedStartTime: null, startTime: observed_at ?? 'not served', endTime: null, url: null }
  return readRuns({ uiUrl: null, generatedAt: '', recentRuns: [run], recentFailures: [] } as unknown as Parameters<typeof readRuns>[0]).latest!.runs[0].state.status
}

export function evidenceLines(row: PipelineRow): EvidenceLine[] {
  return row.evidence.filter(({ kind }) => !ELSEWHERE.includes(kind)).map((proof, index) => {
    const { kind, status, value, observed_at: at } = proof
    const line = { key: `${index}`, status: RECEIPTS.has(status) ? RECEIPTS.get(status)! : { status: 'unknown' } as const, rows: null, code: null, codeText: null, at, sentence: null }
    const sentence = OTHER_RUNS.get(kind)
    if (sentence) {
      const refusal = kind === 'refused_run' ? describeRefusal(value) : null
      return { ...line, label: 'Another run', sentence, status: refusal ? { status: 'refused' } : runStatus(proof), code: refusal?.code ?? null, codeText: refusal?.text ?? null }
    }
    if (kind.startsWith('refresh_rows:')) return { ...line, label: 'Write receipt' }
    if (kind.startsWith('orchestration:')) return { ...line, label: 'Run receipt' }
    if (kind.startsWith('build:')) {
      const label = BUILDS.get(kind)
      return { ...line, label: label ?? 'Build', code: label ? null : kind.slice('build:'.length), rows: isNumber(value) ? Number(value) : null }
    }
    return { ...line, label: 'Other', sentence: 'Evidence not recognised', status: null, code: /^[a-z_]+(:[a-z0-9_.]+)?$/.test(kind) ? kind : null, at: null }
  })
}

// ---- Codes: what the sentence of the next step calls "the code".

export type PanelCode = { label: string } & Refusal

export function panelCodes(row: PipelineRow): PanelCode[] {
  const key = stepKey(row), run = row.last_run
  const refusedRun = row.evidence.find(({ kind }) => kind === 'refused_run')
  // An older backend gives the code as the reason.
  if (key === 'refused') return [{ label: 'Refusal', ...describeRefusal(run?.refusal_code ?? (row.reason === 'run_refused' ? refusedRun?.value : row.reason)) }]
  if (key && ['not_triggered_or_not_seen', 'no_run_seen_tolerance_undecided'].includes(key) && otherRuns(row.evidence) === 'refused') return [{ label: 'Refusal', ...describeRefusal(refusedRun?.value) }]
  if (key === 'unknown' || key === 'unexplained') return [{ label: 'Reason', code: row.reason, text: null }, { label: 'State', code: row.headline, text: null }]
  // The run was refused, and another state came first.
  return isRefused(row.reason) ? [{ label: 'Refusal', ...describeRefusal(run?.refusal_code ?? row.reason) }] : []
}

// The state of an open run that is not known here, as the backend wrote it. Undefined: it is known.
export const unknownRunState = (row: PipelineRow): string | null | undefined => readReason(row) === 'run_state_unknown' ? row.last_run?.outcome ?? row.last_run?.state_type ?? null : undefined

// ---- The last eight days (C2)

// A sentence, or why there is none. `at` is an instant to write.
export type HistoryFact = { state: 'text'; text: string } | { state: 'none' } | { state: 'none_since'; at: string } | { state: 'at'; at: string } | { state: 'not_measured' } | { state: 'not_known' } | { state: 'not_served' }

const unread = (row: PipelineRow): HistoryFact => row.history === undefined ? { state: 'not_served' } : { state: WITHOUT_WRITE_CHECK.includes(row.key) ? 'not_measured' : 'not_known' }

export function lastSuccess(row: PipelineRow): HistoryFact {
  if (!row.history) return unread(row)
  const { last_success_at: at, window_from } = row.history
  return at ? { state: 'at', at } : { state: 'none_since', at: window_from }
}

export function partialStreak(row: PipelineRow, pipelines: readonly PipelineRow[]): HistoryFact {
  if (!row.history) return unread(row)
  const { partial_streak: streak, partial_streak_at_least: atLeast } = row.history
  if (streak === null) return { state: 'not_known' }
  if (streak === 0) return atLeast ? { state: 'not_known' } : { state: 'none' }
  // One that another pipeline starts runs as often as that one.
  const { schedule } = pipelines.find(({ key }) => key === row.triggered_by) ?? row
  const unit = schedule.times_utc.length === 1 ? 'night' : 'run'
  return { state: 'text', text: `${atLeast ? 'At least ' : ''}${streak} ${unit}${streak === 1 ? '' : 's'}` }
}

export type FlowFact = { state: 'read'; text: string; delay: number | null; allRegions: boolean } | { state: 'not_known' } | { state: 'not_served' }

export function lastDays({ key }: PipelineRow, { flows, window }: Pick<OpsPipelines, 'flows' | 'window'>): FlowFact {
  if (flows === undefined) return { state: 'not_served' }
  const flow: FlowRuns | undefined = flows?.find(({ name }) => flowOf(name) === deploymentOf(key))
  if (!flow) return { state: 'not_known' }
  const { runs, failed, crashed, refused, start_delay } = flow
  return { state: 'read', text: `${window?.complete ? '' : 'At least '}${runs} ${runs === 1 ? 'run' : 'runs'}, ${failed + crashed} failed, ${refused} refused`, delay: start_delay?.max_seconds ?? null, allRegions: key.startsWith('market-daily.') }
}

// ---- Schedule

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export function weekdaysText(weekdays: readonly number[]): string | null {
  const days = [...new Set(weekdays)].sort((a, b) => a - b)
  if (!days.length || days.some(day => day < 1 || day > 7)) return null
  if (days.length === 7) return 'Every day'
  const inARow = days.length > 2 && days.at(-1)! - days[0] === days.length - 1
  return inARow ? `${DAYS[days[0] - 1]} to ${DAYS[days.at(-1)! - 1]}` : days.map(day => DAYS[day - 1]).join(', ')
}

export const liveState = (state: string): string | null => ({ active: 'Active', inactive: 'Not active', missing: 'Not in Prefect' } as Record<string, string | undefined>)[state] ?? null
