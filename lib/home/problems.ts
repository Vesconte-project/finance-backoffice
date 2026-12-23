import type { Problem } from '@/components/ui/ProblemList'
import type { OpsPipelines, PipelineRow } from '../answers/ops-pipelines'
import { classify, headline, order, readReason, statusOf } from '../ops/health'
import { clearsWhen, effectOnReaders, HOST_CLEARS_WHEN, pipelineName, pipelineStep } from '../ops/pipelines'
import { stuckNotices, type StuckNotice } from '../operations/host'
import { writtenAt } from '../operations/written'
import { elapsedSeconds, formatDuration, formatTimestamp } from '../ui/format'

// The problems of Home, ready to draw. `served` false: no field gives the time.
export type HomeProblem = Omit<Problem, 'since' | 'action'> & { since: { at: string | null; served: boolean }; step: { label: string; href: string | null } }

const NOT_SERVED = { at: null, served: false }
const rowHref = (key: string) => `/operations?selected=${encodeURIComponent(key)}`

export function homeProblems(answer: OpsPipelines, now: Date): HomeProblem[] {
  const { unread, unexplained } = headline(answer.pipelines, answer)
  const notices = stuckNotices(answer), rows = new Map(answer.pipelines.map(row => [row.key, row]))
  const items: HomeProblem[] = notices.filter(({ kind }) => kind === 'confirmed' || kind === 'suspected').map(notice => hostProblem(notice, now))
  let grouped = false
  for (const { key, cause } of order(answer.pipelines)) {
    const row = rows.get(key)!
    if (unread && readReason(row) === 'run_source_unavailable' && classify(row).part === 'unverified') {
      if (!grouped) items.push(unreadPipelines(answer.pipelines))
      grouped = true
    } else items.push(rowProblem(row, cause !== null, answer, now))
  }
  if (unexplained) items.push({ key: 'summary', mark: 'unknown', effect: 'Pipeline problem reported, not listed', subject: 'The summary', text: 'names a problem that no pipeline here shows', since: NOT_SERVED, owner: null, clearsWhen: null, step: { label: 'See pipelines', href: '/operations' } })
  return [...items, ...notices.filter(({ kind }) => kind === 'not_read').map(notice => hostProblem(notice, now))]
}

function rowProblem(row: PipelineRow, caused: boolean, answer: OpsPipelines, now: Date): HomeProblem {
  const written = writtenAt(now), status = statusOf(row)
  // A row that needs attention always has a step.
  const step = pipelineStep(row, answer, written)!
  const failed = step.key === 'run_failed' && step.line.startsWith('failed')
  const minutes = Math.floor((elapsedSeconds(step.since, now) ?? NaN) / 60)
  return {
    key: row.key, mark: status.status === 'normal' ? 'unknown' : status.status, effect: effectOnReaders(row.key), subject: pipelineName(row.key),
    failure: failed ? 'failed' : undefined, text: failed ? step.line.slice('failed '.length) : /^(?:no run|a run|its) /.test(step.line) ? `, ${step.line}` : step.line,
    since: { at: step.since, served: step.sinceServed }, elapsed: formatDuration(minutes * 60), owner: row.owner === 'unknown' ? null : row.owner,
    clearsWhen: clearsWhen(row, answer, written.day) ?? null, causedByPrevious: caused,
    step: { label: step.action, href: step.to === 'reload' ? null : rowHref(step.to === 'parent' && row.triggered_by ? row.triggered_by : row.key) },
  }
}

// One cause, one item: Prefect did not answer for any of them.
function unreadPipelines(rows: readonly PipelineRow[]): HomeProblem {
  const count = rows.filter(row => readReason(row) === 'run_source_unavailable').length
  return { key: 'prefect', mark: 'unknown', effect: 'Pipelines could not be checked', subject: 'Prefect', text: `did not answer for ${count} ${count === 1 ? 'pipeline' : 'pipelines'}`,
    since: NOT_SERVED, owner: null, clearsWhen: 'The source answers again', step: { label: 'Read again', href: null } }
}

const HOST = {
  confirmed: { mark: 'stuck', effect: 'A run is stuck, pipeline not named', text: 'found no process behind a running run' },
  suspected: { mark: 'stuck_suspected', effect: 'A run may be stuck', text: 'found a running run whose heartbeat stopped' },
  not_read: { mark: 'unknown', effect: 'Stuck runs are not checked', text: 'could not be read' },
} as const

// The hour is the one of the reading, not the one when it began.
function hostProblem({ key, kind, seen }: StuckNotice, now: Date): HomeProblem {
  const { mark, effect, text } = HOST[kind as keyof typeof HOST]
  const ago = seen && formatTimestamp(seen, { format: 'relative', now })
  const host = { key, mark, effect, subject: 'Host monitor', text, owner: 'infra', clearsWhen: HOST_CLEARS_WHEN, step: { label: 'See running runs', href: '/operations/runs?state=running' } }
  if (kind === 'not_read') return { ...host, text: seen ? `could not be read, last read ${writtenAt(now).time(seen)}` : text, since: NOT_SERVED }
  if (!seen) return { ...host, subject: 'The summary', text: 'reports a stuck run that is not listed', since: NOT_SERVED }
  return { ...host, since: { at: seen, served: true }, elapsed: ago && ago.state === 'ok' ? `seen ${ago.text}` : null }
}

// What the title leaves out, without zeros. When nothing was verified, the title already speaks of all of them.
export function homeParts(answer: OpsPipelines): string[] {
  const { groups, nothingVerified } = headline(answer.pipelines, answer)
  const parts = [[groups.ran, 'ran, freshness not proven'], [groups.progress, 'running or waiting'], [nothingVerified ? 0 : groups.unverified, 'other not verified'], [groups.off, 'off']] as const
  return parts.filter(([count]) => count > 0).map(([count, words]) => `${count} ${words}`)
}
