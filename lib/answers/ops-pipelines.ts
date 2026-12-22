import { code, count, day, flag, identifier, instant, isCode, list, MalformedAnswer, nullable, optional, prefectUrl, row } from './shape'

// GET /v1/admin/ops/pipelines. The rows keep the names of the contract, except `reason`
// (run_health_reason) and `triggered_by`, which `lib/ops/health.ts` reads from the row.
// `label` and `user_loss` are left out: the backend writes them in Portuguese.

export const SOURCE_KEYS = ['cadence', 'host_monitor', 'prefect', 'source_runs', 'feature_builds', 'watermarks', 'settled_sessions'] as const
export type SourceKey = typeof SOURCE_KEYS[number]
// Only `ok` was read whole. An absent source counts as unavailable.
export type EvidenceSource = { status: string; observed_at: string | null; error_code: string | null }
// The research data set says nothing about a pipeline, so it stays out of `allSourcesRead`.
// Undefined on a backend that does not send it yet (C2).
export type EvidenceSources = Record<SourceKey, EvidenceSource> & { research_dataset?: EvidenceSource }

export type PipelineProof = { source: string; kind: string; status: string; value: string | null; observed_at: string | null }

export type PipelineRun = {
  id: string; state_type: string; state_name: string
  expected_start_at: string; started_at: string | null; ended_at: string | null
  url: string | null
  // Undefined on a backend that does not send them yet (C2), here and below.
  outcome?: string; refusal_code?: string | null; state_since?: string | null
}

export type PipelineHistory = { last_success_at: string | null; partial_streak: number | null; partial_streak_at_least: boolean; partial_streak_reason: string | null; window_from: string }

export type PipelineRow = {
  key: string; owner: string; critical: boolean
  headline: string; reason: string; freshness: string; freshness_reason: string; evidence_quality: string
  triggered_by: string | null
  schedule: { kind: string; times_utc: string[]; weekdays: number[]; live_state: string; matches_registry: boolean | null }
  expected_at: string | null; next_expected_at: string | null
  last_run: PipelineRun | null
  evidence: PipelineProof[]
  // Of the whole answer. Without it the receipts in `evidence` prove nothing.
  receiptsRead: boolean
  // Null: the backend could not tell.
  history?: PipelineHistory | null
}

export type HostAlarm = { kind: string; code: string; certainty: string; pending: boolean; observed_at: string }
// `as_of` is when a run last wrote the verdict: it moves while the session stays the same.
export type SettledSession = { mic: string; session: string; as_of: string; regions: string[] }
export type FlowRuns = {
  name: string; runs: number; failed: number; crashed: number; refused: number; cancelled: number; awaiting_retry: number; not_started: number
  start_delay: { max_seconds: number; latest_seconds: number; runs_measured: number } | null
}

export type OpsPipelines = {
  generated_at: string
  summary: string
  // Without `hostRead` an empty list proves nothing.
  alarms: HostAlarm[]; hostRead: boolean
  receiptsRead: boolean; allSourcesRead: boolean
  sources: EvidenceSources
  // Null when they were not read.
  settled_sessions: SettledSession[] | null
  pipelines: PipelineRow[]
  window?: { from: string; to: string; complete: boolean } | null
  flows?: FlowRuns[] | null
  research_publication?: { status: string; cutoff: string | null; first_published_at: string | null }
  not_covered?: string[]
}

export function parseOpsPipelines(payload: unknown): OpsPipelines {
  const answer = row(payload)
  const sources = readSources(answer.sources)
  const sessions = list(readSession)(answer.settled_sessions)
  const pipelines = list(value => readPipeline(value, sources.source_runs.status === 'ok'))(answer.pipelines)
  // The registry is fixed. Hiding a wrong row would change the sums.
  if (!pipelines.length || new Set(pipelines.map(({ key }) => key)).size !== pipelines.length) throw new MalformedAnswer('The pipelines are not a registry.')
  return {
    generated_at: instant(answer.generated_at),
    summary: code(row(answer.summary).headline),
    alarms: list(readAlarm)(answer.host_alarms),
    hostRead: sources.host_monitor.status === 'ok',
    receiptsRead: sources.source_runs.status === 'ok',
    allSourcesRead: SOURCE_KEYS.every(key => sources[key].status === 'ok'),
    sources,
    settled_sessions: ['ok', 'partial'].includes(sources.settled_sessions.status) ? sessions : null,
    pipelines,
    window: optional(nullable(readWindow))(answer.window),
    flows: optional(nullable(list(readFlow)))(answer.flows),
    research_publication: optional(readPublication)(answer.research_publication),
    not_covered: optional(list(code))(answer.not_covered),
  }
}

function readSources(value: unknown): EvidenceSources {
  const served = new Map(list(row)(value).map(source => [source.key, source]))
  const read = (key: string): EvidenceSource | undefined => {
    const source = served.get(key)
    return source && { status: code(source.status), observed_at: nullable(instant)(source.observed_at), error_code: nullable(code)(source.error_code) }
  }
  const sources = Object.fromEntries(SOURCE_KEYS.map(key => [key, read(key) ?? { status: 'unavailable', observed_at: null, error_code: null }])) as Record<SourceKey, EvidenceSource>
  return { ...sources, research_dataset: read('research_dataset') }
}

function readPipeline(value: unknown, receiptsRead: boolean): PipelineRow {
  const pipeline = row(value), schedule = row(pipeline.schedule)
  return {
    key: identifier(pipeline.key),
    owner: code(pipeline.owner),
    critical: flag(pipeline.critical),
    headline: code(pipeline.headline),
    reason: code(pipeline.run_health_reason),
    freshness: code(pipeline.freshness),
    freshness_reason: code(pipeline.freshness_reason),
    evidence_quality: code(pipeline.evidence_quality),
    triggered_by: nullable(identifier)(schedule.triggered_by),
    schedule: { kind: code(schedule.kind), times_utc: list(code)(schedule.times_utc), weekdays: list(count)(schedule.weekdays),
      live_state: code(schedule.live_state), matches_registry: nullable(flag)(schedule.matches_registry) },
    expected_at: nullable(instant)(pipeline.expected_at),
    next_expected_at: nullable(instant)(pipeline.next_expected_at),
    last_run: nullable(readRun)(pipeline.last_run),
    evidence: list(readProof)(pipeline.evidence),
    receiptsRead,
    history: optional(nullable(readHistory))(pipeline.history),
  }
}

// The newest closed session of the region of a pipeline, as in `market-daily.eu`.
export function newestSession(sessions: SettledSession[], key: string): SettledSession | undefined {
  const region = key.split('.')[1]
  return sessions.filter(({ regions }) => region !== undefined && regions.includes(region))
    .sort((a, b) => b.session.localeCompare(a.session) || Date.parse(b.as_of) - Date.parse(a.as_of))[0]
}

function readRun(value: unknown): PipelineRun {
  const run = row(value)
  return {
    id: identifier(run.id), state_type: code(run.state_type), state_name: code(run.state_name),
    expected_start_at: instant(run.expected_start_at), started_at: nullable(instant)(run.started_at), ended_at: nullable(instant)(run.ended_at),
    url: prefectUrl(run.url),
    outcome: optional(code)(run.outcome), refusal_code: optional(nullable(code))(run.refusal_code), state_since: optional(nullable(instant))(run.state_since),
  }
}

// `value` is a count, a day, an instant or a code, by `kind`. Anything else is not known.
function readProof(value: unknown): PipelineProof {
  const proof = row(value)
  return { source: code(proof.source), kind: code(proof.kind), status: code(proof.status), value: isCode(proof.value) ? proof.value : null, observed_at: nullable(instant)(proof.observed_at) }
}

function readHistory(value: unknown): PipelineHistory {
  const history = row(value)
  return { last_success_at: nullable(instant)(history.last_success_at), partial_streak: nullable(count)(history.partial_streak), partial_streak_at_least: flag(history.partial_streak_at_least),
    partial_streak_reason: nullable(code)(history.partial_streak_reason), window_from: instant(history.window_from) }
}

function readAlarm(value: unknown): HostAlarm {
  const alarm = row(value)
  return { kind: code(alarm.kind), code: code(alarm.code), certainty: code(alarm.certainty), pending: flag(alarm.pending), observed_at: instant(alarm.observed_at) }
}

function readSession(value: unknown): SettledSession {
  const session = row(value)
  return { mic: code(session.mic), session: day(session.session), as_of: instant(session.as_of), regions: list(code)(session.regions) }
}

function readWindow(value: unknown) {
  const window = row(value)
  return { from: instant(window.from), to: instant(window.to), complete: flag(window.complete) }
}

function readFlow(value: unknown): FlowRuns {
  const flow = row(value)
  return {
    name: flowName(flow.name), runs: count(flow.runs), failed: count(flow.failed), crashed: count(flow.crashed), refused: count(flow.refused),
    cancelled: count(flow.cancelled), awaiting_retry: count(flow.awaiting_retry), not_started: count(flow.not_started),
    start_delay: nullable(delay => { const { max_seconds, latest_seconds, runs_measured } = row(delay)
      return { max_seconds: count(max_seconds), latest_seconds: count(latest_seconds), runs_measured: count(runs_measured) } })(flow.start_delay),
  }
}

// `flow/deployment`.
function flowName(value: unknown): string {
  if (typeof value !== 'string' || !value.split('/').every(isCode)) throw new MalformedAnswer('A flow has no name.')
  return value
}

function readPublication(value: unknown) {
  const publication = row(value)
  return { status: code(publication.status), cutoff: nullable(day)(publication.cutoff), first_published_at: nullable(instant)(publication.first_published_at) }
}
