import type { ReactNode } from 'react'
import Duration from '@/components/ui/Duration'
import FactList, { type Fact } from '@/components/ui/FactList'
import LinkButton, { TextLink } from '@/components/ui/LinkButton'
import MissingValue, { QuietFact } from '@/components/ui/MissingValue'
import ReadAgain from '@/components/ui/ReadAgain'
import Relations, { type Relation } from '@/components/ui/Relations'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import { newestSession, type OpsPipelines, type PipelineRow } from '@/lib/answers/ops-pipelines'
import { classify, statusOf } from '@/lib/ops/health'
import { clearsWhen, deploymentOf, effectLabel, effectOnReaders, pipelineName, pipelineStep, stateNote, WITHOUT_WRITE_CHECK } from '@/lib/ops/pipelines'
import { pipelineSources } from '@/lib/ops/sources'
import { evidenceLines, lastDays, lastSuccess, liveState, NOT_SERVED, panelCodes, partialStreak, rowsReturned, unknownRunState, weekdaysText, type HistoryFact } from '@/lib/operations/panel'
import { writtenAt } from '@/lib/operations/written'
import { DataDate, NextRun } from './cells'
import styles from './Panel.module.css'

type PanelProps = { row: PipelineRow; answer: OpsPipelines; now: string }

export const pipelineHref = (key: string) => `/operations?selected=${encodeURIComponent(key)}`
const runsHref = (key: string) => `/operations/runs?flow=${encodeURIComponent(deploymentOf(key))}`

const Code = ({ children }: { children: string }) => <span className={styles.mono}>{children}</span>
const NotServed = () => <MissingValue reason="not_available" label={NOT_SERVED} />

function StepAction({ to, label, row }: { to: 'run' | 'runs' | 'parent' | 'reload'; label: string; row: PipelineRow }) {
  if (to === 'reload') return <ReadAgain variant="primary">{label}</ReadAgain>
  if (to === 'parent' && row.triggered_by) return <LinkButton variant="primary" href={pipelineHref(row.triggered_by)}>{label}</LinkButton>
  const url = to === 'run' ? row.last_run?.url : null
  return <LinkButton variant="primary" href={url ?? runsHref(row.key)} external={Boolean(url)}>{label}</LinkButton>
}

/** Everything that is known of one pipeline, and why the rest is not. */
export default function PipelinePanel({ row, answer, now }: PanelProps) {
  const written = writtenAt(now), step = pipelineStep(row, answer, written), run = row.last_run, off = classify(row).group === 'off'
  const meta = run?.started_at ? <>last run <Timestamp value={run.started_at} format="time" now={now} /></> : off ? 'turned off on purpose' : row.expected_at ? <>due <Timestamp value={row.expected_at} format="time" now={now} /></> : null
  const codes = panelCodes(row)
  return (
    <SidePanel
      title={pipelineName(row.key)} status={statusOf(row)} meta={meta}
      next={step ? { text: step.pane, clearsWhen: clearsWhen(row, answer, written.day), action: <StepAction to={step.to} label={step.action} row={row} /> } : undefined}
    >
      {codes.length ? <PanelSection title="Code">{codes.map(({ label, code, text }) => (
        <div key={label}><FactList items={[{ label, value: code ? <Code>{code}</Code> : text }]} />{code && text ? <p className={styles.note}>{text}</p> : null}</div>
      ))}</PanelSection> : null}
      <RunSection row={row} now={now} linked={step?.to === 'run'} />
      <EvidenceSection row={row} answer={answer} now={now} />
      <LastDays row={row} answer={answer} now={now} />
      <PanelSection title={effectLabel(row)}><p className={styles.note}>{effectOnReaders(row.key)}.</p></PanelSection>
      <RelationSection row={row} answer={answer} />
      <ScheduleSection row={row} now={now} />
    </SidePanel>
  )
}

function RunSection({ row, now, linked }: Pick<PanelProps, 'row' | 'now'> & { linked: boolean }) {
  const run = row.last_run, note = stateNote(row), unknown = unknownRunState(row)
  const time = (value: string | null) => <Timestamp value={value} format="time" now={now} missing="not_recorded" />
  // Without a run, what the backend did not find is not an hour that is missing.
  const ofRun = (label: string, value: string | null): Fact => ({ label, value: run ? time(value) : null })
  return (
    <PanelSection title="Run" note={run?.url && !linked ? <TextLink external href={run.url}>See the run</TextLink> : undefined}>
      {note ? <p className={styles.note}>{note}</p> : null}
      <FactList items={[
        { label: 'Due', value: time(row.expected_at) }, ofRun('Started', run?.started_at ?? null), ofRun('Ended', run?.ended_at ?? null),
        { label: 'State', value: unknown === undefined ? run && <Code>{run.state_name}</Code> : unknown && <Code>{unknown}</Code> },
      ]} />
    </PanelSection>
  )
}

function Rows({ row }: { row: PipelineRow }) {
  const rows = rowsReturned(row)
  if (rows.state === 'count') return <span className={styles.mono}>{rows.count.toLocaleString('en-US')}</span>
  if (rows.state === 'builds') return 'See the builds below'
  return rows.state === 'not_measured' ? <QuietFact fact="Not measured" /> : <MissingValue reason="not_known" />
}

function EvidenceSection({ row, answer, now }: PanelProps) {
  const lines = evidenceLines(row), session = newestSession(answer.settled_sessions ?? [], row.key)
  const unread = pipelineSources({ state: 'ok', data: answer }).filter(({ state }) => state !== 'read').map(({ label, state }) => `${label} ${state === 'partial' ? 'partly read' : 'not read'}`)
  // The backend says it of this pipeline. It is not complete above a source of the page that was not read.
  const quality = unread.length ? 'Partial' : { COMPLETE: 'Complete', PARTIAL: 'Partial' }[row.evidence_quality]
  return (
    <PanelSection title="Evidence">
      <FactList items={[
        { label: 'Rows', value: <Rows row={row} /> },
        { label: 'Data', value: <><DataDate row={row} now={now} />{row.headline === 'STALE' && session ? <span className={styles.muted}>last session <Timestamp value={session.session} format="day" now={now} /></span> : null}</> },
        { label: 'Readings', value: <>{quality ?? <MissingValue reason="not_known" />} <Timestamp value={answer.generated_at} format="time" now={now} muted /></> },
      ]} />
      {rowsReturned(row).state === 'count' ? <p className={styles.small}>Rows returned by the source</p> : null}
      {WITHOUT_WRITE_CHECK.includes(row.key) ? <p className={styles.small}>No write check for this pipeline</p> : null}
      {unread.length ? <p className={styles.small}>{unread.join(', ')}</p> : null}
      {lines.length ? (
        <ul className={styles.evidence}>
          {lines.map(({ key, label, status, rows, code, codeText, at, sentence }) => (
            <li key={key}>
              {sentence ? <span className={styles.sentence}>{sentence}</span> : <span className={styles.muted}>{label}:</span>}
              {status ? <StatusBadge {...status} /> : sentence ? null : <MissingValue reason="not_recorded" />}
              {code ? <Code>{code}</Code> : null}
              {codeText ? <span className={styles.muted}>{codeText}</span> : null}
              {rows === null ? null : <span className={styles.mono}>{rows.toLocaleString('en-US')} rows</span>}
              {at ? <Timestamp value={at} format="time" now={now} muted /> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </PanelSection>
  )
}

function History({ fact, now }: { fact: HistoryFact; now: string }): ReactNode {
  switch (fact.state) {
    case 'text': return fact.text
    case 'none': return <QuietFact fact="None" />
    case 'none_since': return <span>None confirmed since <Timestamp value={fact.at} format="day" now={now} /></span>
    case 'at': return <Timestamp value={fact.at} format="time" now={now} />
    case 'not_measured': return <QuietFact fact="Not measured" />
    case 'not_known': return <MissingValue reason="not_known" />
    case 'not_served': return <NotServed />
  }
}

function LastDays({ row, answer, now }: PanelProps) {
  const flow = lastDays(row, answer)
  return (
    <PanelSection title="Last 8 days">
      <FactList items={[
        { label: 'Last success', value: <History fact={lastSuccess(row)} now={now} /> },
        { label: 'Partial in a row', value: <History fact={partialStreak(row, answer.pipelines)} now={now} /> },
        { label: 'Runs', value: flow.state === 'not_served' ? <NotServed /> : flow.state === 'read' ? <span>{flow.text}{flow.allRegions ? <span className={styles.muted}>. All regions together</span> : null}</span> : null },
      ]} />
      {flow.state === 'read' ? <p className={`${styles.small} ${styles.delay}`}>Longest start delay <Duration seconds={flow.delay} /></p> : null}
    </PanelSection>
  )
}

function RelationSection({ row, answer: { pipelines } }: Pick<PanelProps, 'row' | 'answer'>) {
  const relation = (words: string, key: string): Relation => {
    const other = pipelines.find(candidate => candidate.key === key)
    return { relation: words, href: pipelineHref(key), label: pipelineName(key), status: other && statusOf(other) }
  }
  const items = [...(row.triggered_by ? [relation('Started by', row.triggered_by)] : []), ...pipelines.filter(other => other.triggered_by === row.key).map(({ key }) => relation('Starts', key))]
  return items.length ? <PanelSection title="Relations"><Relations items={items} /></PanelSection> : null
}

function ScheduleSection({ row, now }: Pick<PanelProps, 'row' | 'now'>) {
  const { kind, times_utc: times, weekdays, live_state, matches_registry: matches } = row.schedule, live = liveState(live_state)
  const hours = kind === 'cron' ? [
    { label: 'Hours, UTC', value: times.join(', '), mono: true }, { label: 'Days', value: weekdaysText(weekdays) },
    { label: 'In Prefect', value: live && <span>{live}{live_state === 'active' && matches === false ? ', Prefect has other hours' : null}</span> },
    ...(matches === null ? [{ label: 'Same hours', value: null }] : []),
  ] : []
  return (
    <PanelSection title="Schedule">
      <FactList items={[{ label: 'Next run', value: <NextRun row={row} now={now} /> }, ...hours, { label: 'Owner', value: row.owner === 'unknown' ? null : row.owner }, { label: 'Key', value: row.key, mono: true, copy: row.key }]} />
    </PanelSection>
  )
}
