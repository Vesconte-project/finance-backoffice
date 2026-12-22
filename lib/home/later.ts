import type { PipelineRow } from '../answers/ops-pipelines'
import { classify } from '../ops/health'
import { pipelineName } from '../ops/pipelines'

// What the schedules still have for today, in UTC. No hour here says that a run will happen.
export type LaterRow = { key: string; name: string; /** Null: the schedule could not be read. */ times: string[] | null; note: string | null }

export function laterToday(pipelines: readonly PipelineRow[], now: Date): LaterRow[] {
  const weekday = now.getUTCDay() || 7, clock = now.toISOString().slice(11, 16)
  return pipelines.flatMap((row): LaterRow[] => {
    const { kind, times_utc: times, weekdays, live_state: live, matches_registry: matches } = row.schedule
    if (kind !== 'cron' || classify(row).group === 'off' || !weekdays.includes(weekday)) return []
    const readable = times.every(time => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))
    const left = times.filter(time => time > clock).sort()
    if (readable && !left.length) return []
    const note = live === 'unknown' ? 'schedule not verified' : live !== 'active' ? 'schedule not active' : matches === false ? 'Prefect has other hours' : null
    return [{ key: row.key, name: pipelineName(row.key), times: readable ? left : null, note }]
  }).sort((a, b) => (a.times?.[0] ?? '99').localeCompare(b.times?.[0] ?? '99') || a.key.localeCompare(b.key))
}
