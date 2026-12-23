import LinkButton from '@/components/ui/LinkButton'
import ListPage from '@/components/ui/ListPage'
import MissingValue from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import ReadAgain from '@/components/ui/ReadAgain'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import type { Column } from '@/components/ui/table-view'
import { runDuration } from '@/lib/ops/runs'
import { flowOptions, STATE_OPTIONS, type RunRow, type RunsPage } from '@/lib/operations/runs'
import type { FilterSpec } from '@/lib/ui/filters'
import { PhoneWords, RunTime } from './cells'
import ForgetSelected from './ForgetSelected'
import { PhoneReading } from './Reading'
import RunningNotice from './RunningNotice'
import RunPanel from './RunPanel'
import panel from './Panel.module.css'
import styles from './Runs.module.css'

export const runColumns = (now: string): Column<RunRow>[] => [
  { key: 'state', label: 'State', width: 170, phone: 'badge', render: run => <StatusBadge {...run.state.status} /> },
  { key: 'flow', label: 'Flow', strong: true, rowHeader: true, phone: 'title', render: run => run.flowName ?? <MissingValue reason="not_recorded" /> },
  { key: 'started', label: 'Started', width: 170, mono: true, phone: 'start', phoneLabel: '', render: run => run.group === 'late'
    ? <><span className={panel.words}>Due </span><Timestamp value={run.expectedAt} format="time" now={now} missing="not_recorded" /></>
    : <>{run.startedAt ? null : <PhoneWords>Started</PhoneWords>}<Timestamp value={run.startedAt} format="time" now={now} missing="not_recorded" /></> },
  { key: 'duration', label: 'Duration', width: 170, mono: true, phone: 'end', phoneLabel: '', render: run => <>{runDuration(run) ? null : <PhoneWords>Duration</PhoneWords>}<RunTime run={run} now={now} /></> },
]

/** `selected` and `flow`: as the address has them. A run that is not listed is said, and opens nothing. */
export default function RunList({ page, now, selected, flow }: { page: RunsPage; now: string; selected: string | null; flow: string | null }) {
  const { rows, groups, notices, latest, more, uiUrl, generatedAt } = page
  const absent = Boolean(selected) && !rows.some(({ id }) => id === selected)
  const running = rows.filter(({ state }) => state.filter === 'running').map(({ flow }) => flow)
  const filters: FilterSpec = { selects: [
    { param: 'state', label: 'State', options: [{ value: '', label: 'Any' }, ...STATE_OPTIONS] },
    { param: 'flow', label: 'Flow', options: [{ value: '', label: 'Any' }, ...flowOptions(rows, flow)] },
  ] }
  return (
    <ListPage
      caption="Runs, newest first" rows={rows} rowKey={run => run.id} columns={runColumns(now)} groups={groups} groupOf={run => run.group}
      filters={filters} facets={run => ({ values: { state: run.state.filter, flow: run.flow ?? [] } })}
      panel={run => <RunPanel run={run} now={now} />}
      notices={<>
        <PhoneReading readAt={generatedAt} now={now} />
        {absent ? <><ForgetSelected /><PromptPanel size="line" tone="warning" title={latest === null ? 'That run is not in the runs that were read.' : 'That run is not in the latest runs.'} /></> : null}
        {notices.map(({ title, description }) => <PromptPanel key={title} size="line" tone="warning" title={title} description={description} />)}
        {latest !== null ? <RunningNotice flows={running} latest={latest} action={uiUrl ? <LinkButton href={uiUrl} external>Open Prefect</LinkButton> : undefined} /> : null}
      </>}
      failed={!rows.length && latest === null ? <PromptPanel tone="error" label="Error" title="Runs could not be read" description="No list that came back proves anything." action={<ReadAgain>Try again</ReadAgain>} /> : undefined}
      empty={<PromptPanel tone="empty" label="Runs" title="No runs returned" description="Prefect returned no recent run." />}
      noMatch={{ title: 'No run matches', description: latest === null ? 'The latest runs were not read.' : 'Only the latest runs were read.' }}
      footer={<p className={styles.notes}>{rows.length} {rows.length === 1 ? 'run' : 'runs'} read{more ? ', more may exist' : ''}. Filters apply to the runs read, not to all history. Completed means the run ended. It does not prove new data.</p>}
    />
  )
}
