import assert from 'node:assert/strict'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'vitest'
import { LastRun } from '@/components/operations/cells'
import { Restore } from '@/components/operations/Recovery'
import { runColumns } from '@/components/operations/RunList'
import type { PipelineRow } from '@/lib/answers/ops-pipelines'
import type { RunRow } from '@/lib/operations/runs'
import { daysBetween } from '@/lib/operations/written'

const NOW = '2026-12-22T09:02:00Z'
const text = (node: ReactNode) => renderToStaticMarkup(node).replace(/<[^>]+>/g, '')

test('the age of a restore is the distance between the two dates', () => {
  const none = { result: null, utc: null }
  const age = (utc: string) => text(<Restore now={NOW} backups={{ backup: none, maintenance: none, withinLimit: null, restoreMatchesBackup: true, restore: { result: 'ok', utc } }} />)
  assert.deepEqual(['2026-12-22T00:00:00Z', '2026-12-21T10:00:00Z', '2026-12-20T23:00:00Z', '2026-12-06T10:00:00Z'].map(age), ['Dec 22, today', 'Dec 21, 1 d ago', 'Dec 20, 2 d ago', 'Dec 6, 16 d ago'])
  // A clock that is ahead gives no age.
  assert.equal(age('2026-12-23T01:00:00Z'), 'Dec 23')
  assert.equal(daysBetween(NOW, '2027-01-17T00:00:00Z'), 26)
})

test('a run that ended is measured to its end, and one still going to now', () => {
  const row = (state_type: string, reason: string, ended_at: string | null) => ({ key: 'release-calendar-daily', critical: true, headline: 'UNKNOWN', reason, evidence: [], schedule: { live_state: 'active' }, last_run: { state_type, state_name: null, started_at: '2026-12-22T08:00:00Z', ended_at } }) as unknown as PipelineRow
  const last = (...values: Parameters<typeof row>) => text(<LastRun row={row(...values)} now={NOW} />)
  assert.match(last('COMPLETED', 'run_returned_rows', '2026-12-22T08:21:00Z'), /21 min$/)
  assert.match(last('RUNNING', 'run_in_progress', null), /1 h 2 min so far$/)
  assert.doesNotMatch(last('PAUSED', 'run_in_progress', null), /min/)
})

test('on the phone a duration that is not known says what it is', () => {
  const duration = (endedAt: string | null) => text(runColumns(NOW).find(({ key }) => key === 'duration')!.render({ state: { filter: 'completed', ended: true }, startedAt: '2026-12-22T07:30:00Z', endedAt } as RunRow))
  assert.equal(duration(null), 'Duration Not known')
  assert.equal(duration('2026-12-22T07:33:00Z'), '3 min')
})
