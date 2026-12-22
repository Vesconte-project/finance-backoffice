import type { NightRow, NightRun } from '@/components/ui/NightTimeline'
import type { PipelineRow } from '../answers/ops-pipelines'
import { classify, isRunning, readReason, statusOf } from '../ops/health'
import { pipelineName } from '../ops/pipelines'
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

export function nightRows(pipelines: readonly PipelineRow[], now: Date): Night {
  const { from } = nightWindow(now)
  const all = pipelines.filter(row => classify(row).group !== 'off').map(row => ({ row, run: nightRun(row) }))
  // Only what ran well leaves the figure: any other end keeps its row and its word.
  const isEarlier = ({ run }: typeof all[number]) => run.state === 'ran' && Date.parse(run.end ?? run.start!) < Date.parse(from)
  const shown = all.filter(item => !isEarlier(item))
  const count = (...states: NightRun['state'][]) => shown.filter(({ run }) => states.includes(run.state)).length
  const said = [[count('failed'), 'with a problem'], [count('unseen'), 'without a run seen'], [count('running'), 'running']] as const
  const parts = said.filter(([number]) => number > 0).map(([number, words]) => `${number} ${words}`)
  return {
    rows: shown.map(({ row, run }) => ({ key: row.key, label: pipelineName(row.key), href: `/operations?selected=${encodeURIComponent(row.key)}`, runs: [run] })),
    earlier: all.filter(isEarlier).map(({ row, run }) => ({ key: row.key, name: pipelineName(row.key), at: run.start! })).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)),
    summary: `${shown.length} ${shown.length === 1 ? 'pipeline' : 'pipelines'} since ${writtenAt(now).time(from)}${parts.length ? `: ${parts.join(', ')}` : ''}.`,
  }
}

// Up to three are named. Null: nothing ran earlier, or there are more.
export function earlierText(earlier: Night['earlier'], now: Date): string | null {
  if (!earlier.length || earlier.length > 3) return null
  return earlier.map(({ name, at }) => `${name} ran earlier, ${writtenAt(now).time(at)}.`).join(' ')
}
