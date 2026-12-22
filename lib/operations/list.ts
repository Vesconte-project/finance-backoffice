import type { EvidenceSources, OpsPipelines, PipelineRow, SourceKey } from '../answers/ops-pipelines'
import { classify, GROUPS, order, statusOf, type Group } from '../ops/health'
import type { TableGroup } from '../ui/table'

// The order of the list: what needs attention as on Home, then the newest run first.
export function listOrder(pipelines: readonly PipelineRow[]): PipelineRow[] {
  const attention = order(pipelines).map(({ key }) => key)
  const place = (row: PipelineRow) => GROUPS.indexOf(classify(row).group)
  const started = (row: PipelineRow) => row.last_run?.started_at ? Date.parse(row.last_run.started_at) : -Infinity
  return [...pipelines].sort((a, b) => {
    if (place(a) !== place(b)) return place(a) - place(b)
    if (classify(a).group === 'attention') return attention.indexOf(a.key) - attention.indexOf(b.key)
    return started(a) === started(b) ? a.key.localeCompare(b.key) : started(b) - started(a)
  })
}

const NAMES: Record<Group, string> = { attention: 'Needs attention', progress: 'In progress', unverified: 'Not verified', ran: 'Ran', off: 'Off' }

export function listGroups(pipelines: readonly PipelineRow[]): TableGroup[] {
  const inGroup = (group: Group) => pipelines.filter(row => classify(row).group === group)
  const notes: Record<Group, string | undefined> = {
    attention: attentionNote(inGroup('attention')), progress: 'Running now, or waiting to run', unverified: 'Not critical',
    ran: inGroup('ran').some(({ freshness }) => freshness !== 'FRESH') ? 'No proof yet that the data is up to date' : undefined, off: 'Turned off on purpose',
  }
  return GROUPS.map(key => ({ key, label: NAMES[key], note: notes[key] }))
}

// "2 failed, 1 refused, 2 not verified": only a confirmed problem has its own word.
function attentionNote(rows: readonly PipelineRow[]): string {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const { part } = classify(row), word = part === 'problem' ? statusOf(row).label.toLowerCase() : part === 'refused' ? 'refused' : 'not verified'
    counts.set(word, (counts.get(word) ?? 0) + 1)
  }
  const last = ['refused', 'not verified']
  return [...counts].sort(([a], [b]) => last.indexOf(a) - last.indexOf(b)).map(([word, count]) => `${count} ${word}`).join(', ')
}

const LAST_DAYS = 'Only part of the last 8 days was read.'
// One line for each source of the answer that was not read whole. The host has its own.
const UNREAD: Partial<Record<SourceKey, readonly [title: string, description: string | null, partly: string]>> = {
  prefect: ['Prefect could not be read.', 'Last runs are not known.', LAST_DAYS], source_runs: ['Receipts could not be read.', 'Rows written are not known.', LAST_DAYS], feature_builds: ['Builds could not be read.', null, LAST_DAYS],
  watermarks: ['Data dates could not be read.', null, 'Only part of the data dates was read.'], settled_sessions: ['Closed sessions could not be read.', null, 'Only part of the closed sessions was read.'],
  cadence: ['The schedule list could not be read.', null, 'Only part of the schedule list was read.'],
}
export type SourceNotice = { key: string; title: string; description: string | null }

export function sourceNotices(sources: EvidenceSources): SourceNotice[] {
  const lines = (Object.keys(UNREAD) as SourceKey[]).flatMap((key): SourceNotice[] => {
    const { status, observed_at } = sources[key], [title, description, partly] = UNREAD[key]!
    if (status === 'ok') return []
    return status === 'partial' && observed_at ? [{ key, title: partly, description: null }] : [{ key, title, description }]
  })
  // Three sources share one sentence.
  return lines.filter(({ title }, index) => lines.findIndex(line => line.title === title) === index)
}

// What nobody watches here, by the code of the backend. A code that is not known is shown as it is.
const COVERED_BY_A_LINE = ['on_demand_deployments_health', 'atlas_weekly', 'host_timers', 'alerts']
export const newNotCovered = ({ not_covered }: Pick<OpsPipelines, 'not_covered'>): string[] => (not_covered ?? []).filter(code => !COVERED_BY_A_LINE.includes(code))
