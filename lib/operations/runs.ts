import { parsePrefectOverview, type PrefectOverview } from '../answers/prefect-overview'
import { flowName, PIPELINE_KEYS, deploymentOf } from '../ops/pipelines'
import { readRuns, RUN_FILTERS, type Run, type RunFilter, type Runs } from '../ops/runs'
import type { TableGroup } from '../ui/table'

// The page of the runs. The message of a run and the texts of `errors` stop in this file.

export type RunGroup = 'late' | 'latest' | 'earlier'
export type RunRow = Run & { group: RunGroup; expectedAt: string | null }
export type RunNotice = { title: string; description: string | null }
export type RunsPage = Pick<Runs, 'uiUrl' | 'generatedAt'> & {
  rows: RunRow[]
  groups: TableGroup[]
  notices: RunNotice[]
  // How many runs were read in the group of the latest ones. Null: it was not read.
  latest: number | null
  more: boolean
}

const line = (title: string, description: string | null = null): RunNotice => ({ title, description })

// What was not read. An empty list proves something only when its own reading worked.
function unread({ recentRuns, recentFailures, recentRefusals, lateRuns }: PrefectOverview, errors: readonly unknown[]): RunNotice[] {
  const said = (source: string) => errors.some(error => typeof error === 'string' && error.startsWith(`Prefect ${source} unavailable`))
  const lines: RunNotice[] = []
  const latestSaid = said('recent runs'), failuresSaid = said('recent failures')
  if (recentRuns === null && !latestSaid || recentFailures === null && !failuresSaid) lines.push(line('Runs could not be confirmed.'))
  if (recentRuns === null && latestSaid) lines.push(line('Latest runs could not be read.'))
  // An older backend tells a refusal from a failure only by what it says in that list.
  if (recentFailures === null && failuresSaid) lines.push(line('Failures could not be read.', recentRefusals === undefined ? 'A refused run may show as failed.' : null))
  if (recentRefusals === null && recentFailures !== null) lines.push(line('Refusals could not be read.'))
  if (lateRuns === undefined) lines.push(line('Late runs: not on this backend yet.'))
  if (lateRuns === null) lines.push(line('Late runs could not be read.'))
  return lines
}

export function parseRunsPage(payload: unknown): RunsPage {
  const overview = parsePrefectOverview(payload), runs = readRuns(overview), { late, latest, earlier } = runs
  const rows = rowsOf(runs), notes = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join('. ') || undefined
  return {
    uiUrl: runs.uiUrl, generatedAt: runs.generatedAt, rows, latest: latest && latest.runs.length,
    notices: unread(overview, (payload as { errors: unknown[] }).errors),
    more: [late, latest, earlier].some(list => list?.more),
    groups: [
      { key: 'late', label: 'Late', note: notes(late?.more && 'More may exist') },
      { key: 'latest', label: 'Latest runs', note: notes(latest?.more && 'More may exist') },
      // The part that matters most first: a phone may cut the rest.
      { key: 'earlier', label: 'Earlier failures and refusals', note: notes(earlier?.more && 'More may exist', Boolean(latest?.runs.length) && 'Older than the runs above') },
    ],
  }
}

function rowsOf({ late, latest, earlier }: Runs): RunRow[] {
  // The lists are read one after the other, so a late run may have started meanwhile.
  const started = new Set(latest?.runs.filter(({ startedAt }) => startedAt).map(({ id }) => id))
  const waiting = (late?.runs ?? []).filter(({ id }) => !started.has(id))
    .map((run): RunRow => ({ ...run, group: 'late', startedAt: null, endedAt: null, stateName: null, refusal: null, errorType: null }))
  const listed = (group: RunGroup, runs: readonly Run[] | undefined) => (runs ?? []).map((run): RunRow => ({ ...run, group, expectedAt: null }))
  const seen = new Set<string>()
  return [...waiting, ...listed('latest', latest?.runs), ...listed('earlier', earlier?.runs)].filter(({ id }) => !seen.has(id) && seen.add(id))
}

// The flows of the filter. `asked` is the one in the address: a pipeline that has no run in
// the lists is still a choice, or its link would show the runs of every other one.
export function flowOptions(rows: readonly RunRow[], asked: string | null): { value: string; label: string }[] {
  const flows = new Set(rows.flatMap(({ flow }) => flow ?? []))
  if (asked && PIPELINE_KEYS.some(key => deploymentOf(key) === asked)) flows.add(asked)
  return [...flows].map(value => ({ value, label: flowName(value) })).sort((a, b) => a.label.localeCompare(b.label))
}

const STATE_NAMES: Record<RunFilter, string> = { failed: 'Failed', refused: 'Refused', running: 'Running', completed: 'Completed', other: 'Other' }
export const STATE_OPTIONS = RUN_FILTERS.map(value => ({ value, label: STATE_NAMES[value] }))
