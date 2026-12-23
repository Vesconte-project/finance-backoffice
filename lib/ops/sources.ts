import type { SourceReading } from '@/components/shell/StatusBar'
import type { EvidenceSource, EvidenceSources, OpsPipelines } from '../answers/ops-pipelines'
import type { ReadState } from './read'

// What the status bar says of each reading. The times are the ones the backend gives, never
// the time of the request.

const LABELS: Record<keyof EvidenceSources, string> = {
  prefect: 'Prefect', source_runs: 'Receipts', feature_builds: 'Builds', settled_sessions: 'Sessions', host_monitor: 'Host', watermarks: 'Data dates', cadence: 'Schedule list', research_dataset: 'Research',
}
// These have no news while they are read.
const ONLY_WHEN_MISSING: readonly (keyof EvidenceSources)[] = ['watermarks', 'cadence', 'research_dataset']

/** One line for a whole answer: why it is missing, or nothing once it came. That an object does not exist is an answer. */
export function answerSource(id: string, label: string, reading: ReadState<unknown>): SourceReading {
  const { state } = reading
  return { id, label, readAt: null, state: state === 'ok' || state === 'not_found' ? 'answered' : state === 'not_served' || state === 'no_permission' ? state : 'unavailable' }
}

export function pipelineSources(reading: ReadState<OpsPipelines>): SourceReading[] {
  if (reading.state !== 'ok') return [answerSource('pipelines', 'Pipelines', reading)]
  return (Object.keys(LABELS) as (keyof EvidenceSources)[]).flatMap(key => {
    const source = reading.data.sources[key]
    // Only an optional source can be absent: the backend does not send it yet.
    if (!source || (ONLY_WHEN_MISSING.includes(key) && source.status === 'ok')) return []
    return [{ id: key, answer: 'pipelines', label: LABELS[key], state: stateOf(source), readAt: source.observed_at, code: source.error_code }]
  })
}

function stateOf({ status, observed_at }: EvidenceSource): SourceReading['state'] {
  if (observed_at === null) return 'unavailable'
  return status === 'ok' ? 'read' : status === 'partial' ? 'partial' : 'unavailable'
}
