import type { NightRow, NightRun } from '@/components/ui/NightTimeline'
import type { PipelineRow } from '../answers/ops-pipelines'
import { classify, isRunning, readReason, statusOf } from '../ops/health'
import { pipelineName } from '../ops/pipelines'
import { placeRun, timeScale, type TimeScale } from '../ui/scale'
import { writtenAt } from '../operations/written'

// "Last night": from 18:00 UTC to now. Until it has three hours, the window of today keeps
// the one of the day before.
const HOUR = 3_600_000
export function nightWindow(now: Date): { from: string; to: string } {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 18)
  return { from: new Date(now.getTime() - today >= 3 * HOUR ? today : today - 24 * HOUR).toISOString(), to: now.toISOString() }
}

const FINISHED = ['COMPLETED', 'FAILED', 'CRASHED', 'CANCELLED', 'REFUSED']

// The backend serves one run for each pipeline, so there is one bar.
export function nightRun(row: PipelineRow): NightRun {
  const { group, part } = classify(row), { label } = statusOf(row), run = row.last_run, start = run?.started_at ?? null
  if (isRunning(row)) return { state: 'running', start }
  if (label === 'No run seen' && row.expected_at) return { state: 'unseen', start: row.expected_at }
  const ended = run !== null && (run.ended_at !== null || FINISHED.includes(String(run.outcome ?? run.state_type).toUpperCase()))
  if (!ended || !start) return { state: 'word_only', word: label, start }
  if (part === 'problem') return { state: 'failed', start, end: run.ended_at, word: label }
  if (group === 'ran') return { state: 'ran', start, end: run.ended_at }
  // The chart has its own words for this one.
  return { state: 'unverified', start, end: run.ended_at, word: label === 'Output not verified' ? undefined : label }
}

export type Night = { rows: NightRow[]; earlier: { key: string; name: string; at: string }[]; summary: string }

// What the figure shows, in words. Only what falls in the window is counted since it began.
function summaryOf(items: readonly { row: PipelineRow; run: NightRun }[], scale: TimeScale, from: string): string {
  const isInside = ({ run }: typeof items[number]) => placeRun(run, scale) !== null || scale.at(run.start) !== null
  const timed = items.filter(({ run }) => run.start), untimed = items.filter(({ run }) => !run.start)
  const say = (some: typeof items, one: string, many: string, rest: string) => {
    if (!some.length) return []
    const states = ([['failed', 'with a problem'], ['unseen', 'without a run seen'], ['running', 'running']] as const)
      .map(([state, words]) => [some.filter(({ run }) => run.state === state).length, words] as const).filter(([count]) => count > 0).map(([count, words]) => `${count} ${words}`)
    return [`${some.length} ${some.length === 1 ? one : many} ${rest}${states.length ? `: ${states.join(', ')}` : ''}.`]
  }
  return [
    ...say(timed.filter(isInside), 'pipeline', 'pipelines', `since ${from}`),
    ...say(timed.filter(item => !isInside(item)), 'last run', 'last runs', 'outside this window'),
    ...say(untimed.filter(({ row }) => row.last_run), 'last run', 'last runs', 'without a known start'),
    ...say(untimed.filter(({ row }) => !row.last_run), 'last run', 'last runs', 'not known'),
  ].join(' ')
}

// In the order of the answer, with each pipeline after the one that starts it. The chart keeps this order within a minute.
function parentFirst(rows: readonly PipelineRow[]): PipelineRow[] {
  const byKey = new Map(rows.map(row => [row.key, row])), placed = new Set<PipelineRow>()
  const place = (row: PipelineRow, below: readonly PipelineRow[]) => {
    const parent = byKey.get(row.triggered_by ?? '')
    if (parent && !below.includes(parent)) place(parent, [...below, row])
    placed.add(row)
  }
  for (const row of rows) place(row, [row])
  return [...placed]
}

export function nightRows(pipelines: readonly PipelineRow[], now: Date): Night {
  const { from, to } = nightWindow(now), scale = timeScale(from, to)!
  const all = parentFirst(pipelines).filter(row => classify(row).group !== 'off').map(row => ({ row, run: nightRun(row) }))
  // Only what ran well leaves the figure: any other end keeps its row and its word.
  const isEarlier = ({ run }: typeof all[number]) => run.state === 'ran' && Date.parse(run.end ?? run.start!) < Date.parse(from)
  const shown = all.filter(item => !isEarlier(item))
  return {
    rows: shown.map(({ row, run }) => ({ key: row.key, label: pipelineName(row.key), href: `/operations?selected=${encodeURIComponent(row.key)}`, runs: [run] })),
    earlier: all.filter(isEarlier).map(({ row, run }) => ({ key: row.key, name: pipelineName(row.key), at: run.start! })).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)),
    summary: summaryOf(shown, scale, writtenAt(now).time(from)!),
  }
}

// Up to three are named. Null: nothing ran earlier, or there are more.
export function earlierText(earlier: Night['earlier'], now: Date): string | null {
  if (!earlier.length || earlier.length > 3) return null
  return earlier.map(({ name, at }) => `${name} ran earlier, ${writtenAt(now).time(at)}.`).join(' ')
}
