import Duration from '@/components/ui/Duration'
import MissingValue, { QuietFact } from '@/components/ui/MissingValue'
import Timestamp from '@/components/ui/Timestamp'
import type { PipelineRow } from '@/lib/answers/ops-pipelines'
import { classify, dataDate, isRunning } from '@/lib/ops/health'
import { effectOnReaders, pipelineName } from '@/lib/ops/pipelines'
import { runDuration } from '@/lib/ops/runs'
import type { RunRow } from '@/lib/operations/runs'
import { elapsedSeconds } from '@/lib/ui/format'
import styles from './Panel.module.css'

// The values of a pipeline or a run that its list and its panel share.

/** What the header of a column says on a wide screen, where a value alone would mislead. */
export const PhoneWords = ({ children }: { children: string }) => <span className={styles.onPhone}>{children} </span>

/** Two lines at most in a row of the list. */
export function Effect({ pipeline }: { pipeline: string }) {
  const effect = effectOnReaders(pipeline)
  return <span className={styles.effect} title={effect}>{effect}</span>
}

/** When it started and how long it took. The run before it is not served. */
export function LastRun({ row, now }: { row: PipelineRow; now: string }) {
  const run = row.last_run
  if (!run) return classify(row).group === 'off' ? <QuietFact fact="None" /> : <MissingValue reason="not_known" />
  const running = isRunning(row), seconds = elapsedSeconds(run.started_at, running ? now : run.ended_at)
  return (
    <>
      <Timestamp value={run.started_at} format="time" now={now} missing="not_recorded" />
      {seconds === null ? null : <>{running ? ', ' : ' '}<Duration seconds={seconds} muted />{running ? <span className={`${styles.words} ${styles.soFar}`}> so far</span> : null}</>}
    </>
  )
}

export function DataDate({ row, now }: { row: PipelineRow; now: string }) {
  const data = dataDate(row)
  if (data.kind === 'quiet') return <QuietFact fact={data.show} />
  if (data.kind === 'missing') return <MissingValue reason="not_known" />
  // The mark is the newest of all the markets.
  return <><Timestamp value={data.show} format="day" now={now} />{row.key.startsWith('market-daily.') ? <span className={styles.words}> any market</span> : null}</>
}

export function NextRun({ row, now }: { row: PipelineRow; now: string }) {
  const { kind } = row.schedule
  if (kind === 'disabled' || classify(row).group === 'off') return <QuietFact fact="None" />
  if (kind === 'triggered') return row.triggered_by ? <span className={styles.words}>After {pipelineName(row.triggered_by)}</span> : <MissingValue reason="not_known" />
  return <Timestamp value={row.next_expected_at} format="time" now={now} />
}

export function RunTime({ run, now }: { run: RunRow; now: string }) {
  const duration = runDuration(run)
  if (!duration) return <MissingValue reason="not_known" />
  if ('seconds' in duration) return <Duration seconds={duration.seconds} />
  return <><Duration seconds={elapsedSeconds(duration.since, now)} /><span className={styles.words}> so far</span></>
}
