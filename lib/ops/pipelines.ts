import { newestSession, type OpsPipelines, type PipelineRow } from '../answers/ops-pipelines'
import { classify, dataDate, isQuiet, nextStep, NO_WRITE_CHECK, readReason, stepKey, type HealthRow, type NextStep } from './health'

// What the backoffice says about each pipeline, by the key of the backend registry. A key
// that is not here shows itself.

const NOTHING = 'Nothing visible'
const PIPELINES = new Map<string, { name: string; effect: string }>([
  ['dataops-daily', { name: 'Nightly sources', effect: 'Last night’s source data may be incomplete' }],
  ['feature-build-daily', { name: 'Feature build', effect: 'Rankings and scorecards may be a session behind' }],
  ['market-daily.apac', { name: 'Asia prices', effect: 'Asian charts may stay at the previous close' }],
  ['market-daily.eu', { name: 'Europe prices', effect: 'European charts may stay at the previous close' }],
  ['market-daily.us', { name: 'US prices', effect: 'US charts may stay at the previous close' }],
  ['fundamentals-daily', { name: 'Fundamentals', effect: 'New statements and ratios may be missing' }],
  ['earnings-daily', { name: 'Earnings', effect: 'Earnings dates and results may be out of date' }],
  ['macro-daily', { name: 'Macro series', effect: 'Macro charts may stop at an older release' }],
  ['fx-daily', { name: 'Exchange rates', effect: 'Converted figures may use an older rate' }],
  ['release-calendar-daily', { name: 'Release calendar', effect: 'The economic calendar may be out of date' }],
  ['trading-calendar-daily', { name: 'Trading calendar', effect: 'Expected sessions may be wrong' }],
  ['entity-identity-refresh', { name: 'Entity identity', effect: 'Company names and sectors may be old' }],
  ['listing-lifecycle-probe', { name: 'Listing probe', effect: 'Paused listings may come back late' }],
  ['event-observations-daily', { name: 'Event pilot', effect: NOTHING }],
  ['feature-event-observations-daily', { name: 'Feature event pilot', effect: NOTHING }],
  // C2 takes it out of the registry.
  ['daily-production-inference', { name: 'Daily inference', effect: NOTHING }],
])
export const PIPELINE_KEYS: readonly string[] = [...PIPELINES.keys()]

export const pipelineName = (key: string): string => PIPELINES.get(key)?.name ?? key
export const effectOnReaders = (key: string): string => PIPELINES.get(key)?.effect ?? 'Effect not described'
export const effectLabel = (row: HealthRow): string => ['attention', 'progress', 'unverified'].includes(classify(row).group) ? 'Effect on readers' : 'If it fails'

// The pipelines that leave no receipt of a write: "No write check for this pipeline".
export const WITHOUT_WRITE_CHECK: readonly string[] = [...NO_WRITE_CHECK, 'entity-identity-refresh', 'listing-lifecycle-probe', 'event-observations-daily', 'feature-event-observations-daily']

// The deployment of a pipeline: three regions share one.
export const deploymentOf = (key: string): string => key.split('.')[0]
// The last part of `flow/deployment`, as Prefect names it.
export const flowOf = (deploymentName: string | null): string | null => deploymentName?.split('/').at(-1) || null

// The name of a flow in the list of runs.
export function flowName(flow: string): string {
  if (flow === 'market-daily') return 'Market prices'
  return pipelineName(flow)
}

// How the page writes a value. Null when it cannot.
export type Written = { time: (instant: string) => string | null; day: (date: string) => string | null; duration: (seconds: number) => string | null }

// The next step of a row with its values: the only way to write it, here and in every page.
// Null when the row asks for nothing.
export function pipelineStep(row: PipelineRow, { pipelines, settled_sessions }: Pick<OpsPipelines, 'pipelines' | 'settled_sessions'>, written: Written): NextStep | null {
  const { started_at: started, ended_at: ended } = row.last_run ?? { started_at: null, ended_at: null }
  const seconds = started && ended ? (Date.parse(ended) - Date.parse(started)) / 1000 : -1
  const data = dataDate(row), session = newestSession(settled_sessions ?? [], row.key)
  return nextStep(row, {
    parent: pipelines.find(({ key }) => key === row.triggered_by) ?? null,
    words: {
      parent: row.triggered_by && pipelineName(row.triggered_by), owner: row.owner === 'unknown' ? null : row.owner,
      due: row.expected_at && written.time(row.expected_at), started: started && written.time(started), duration: seconds < 0 ? null : written.duration(seconds),
      data: data.kind === 'date' ? written.day(data.show) : null, session: session ? written.day(session.session) : null,
    },
  })
}

// The sentence of the panel for a row that asks for nothing.
const NOTES = new Map([['run_awaiting_retry', 'The run stopped and will be tried again.'], ['run_pending', 'The run is pending in Prefect.'], ['schedule_retired', 'This pilot was retired.']])
export const stateNote = (row: HealthRow): string | null => ['progress', 'off'].includes(classify(row).group) ? NOTES.get(readReason(row)) ?? null : null

// What the host alarm waits for.
export const HOST_CLEARS_WHEN = 'The host monitor reports OK'

// The date the backend asks of the builds: the UTC day on which the scheduled run of the parent
// started, which may be after midnight. Null when that run is not the one served: a later run
// that took its place does not say when the first one started.
function nightOf(row: PipelineRow, pipelines: readonly PipelineRow[]): string | null {
  const parent = pipelines.find(({ key }) => key === row.triggered_by), run = parent?.last_run
  if (!row.expected_at || !run?.started_at || parent?.expected_at !== row.expected_at) return null
  return Date.parse(run.expected_start_at) === Date.parse(row.expected_at) ? new Date(run.started_at).toISOString().slice(0, 10) : null
}

// "Clears when". Null: not known. Undefined: the row is running, ran or is off, so it
// waits for nothing.
export function clearsWhen(row: PipelineRow, { pipelines, settled_sessions }: Pick<OpsPipelines, 'pipelines' | 'settled_sessions'>, day: Written['day']): string | null | undefined {
  if (isQuiet(row)) return undefined
  if (row.key === 'feature-build-daily') {
    const night = nightOf(row, pipelines), date = night && day(night)
    return date ? `All three builds for ${date} succeed` : 'All three builds succeed'
  }
  switch (stepKey(row)) {
    case 'unknown': case 'unexplained': return null
    case 'refused': return 'A run is admitted and completes'
    case 'off_but_active': return 'The registry and the schedule agree'
    case 'schedule_not_active': return 'The schedule is active and a run is seen'
    case 'run_source_unavailable': case 'output_source_unavailable': return 'The source answers again'
    case 'STALE': {
      const session = newestSession(settled_sessions ?? [], row.key)
      return `The data date reaches ${(session && day(session.session)) || 'the last closed session'}`
    }
  }
  // The proof of a pipeline that is not described here is not known either.
  if (!PIPELINES.has(row.key)) return null
  if (row.key === 'dataops-daily') return 'A full run completes'
  return WITHOUT_WRITE_CHECK.includes(row.key) ? 'A run completes' : 'A run reports rows written'
}
