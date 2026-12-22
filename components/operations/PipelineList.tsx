import ListPage from '@/components/ui/ListPage'
import MissingValue from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import StatusBadge from '@/components/ui/StatusBadge'
import type { Column } from '@/components/ui/table-view'
import type { OpsPipelines, PipelineRow } from '@/lib/answers/ops-pipelines'
import { classify, order, statusOf } from '@/lib/ops/health'
import { effectLabel, effectOnReaders, pipelineName } from '@/lib/ops/pipelines'
import { listGroups, listOrder } from '@/lib/operations/list'
import type { FilterSpec } from '@/lib/ui/filters'
import { DataDate, LastRun, NextRun, PhoneWords } from './cells'
import ForgetSelected from './ForgetSelected'
import NotInThisList from './NotInThisList'
import { SourceLines, StuckLines } from './Notices'
import PipelinePanel from './PipelinePanel'
import { PhoneReading } from './Reading'

export const pipelineColumns = (now: string): Column<PipelineRow>[] => [
  { key: 'health', label: 'Health', width: 166, phone: 'badge', render: row => <StatusBadge {...statusOf(row)} /> },
  { key: 'name', label: 'Pipeline', width: 134, strong: true, rowHeader: true, phone: 'title', render: row => pipelineName(row.key) },
  { key: 'last', label: 'Last run', width: 172, mono: true, phone: 'start', phoneLabel: '', render: row => <>{row.last_run?.started_at ? null : <PhoneWords>Last run</PhoneWords>}<LastRun row={row} now={now} /></> },
  { key: 'date', label: 'Data date', width: 130, mono: true, phone: 'hidden', render: row => <DataDate row={row} now={now} /> },
  { key: 'next', label: 'Next run', width: 136, mono: true, phone: 'hidden', render: row => <NextRun row={row} now={now} /> },
  { key: 'owner', label: 'Owner', width: 110, muted: true, hideBelow: 840, phone: 'hidden', render: row => row.owner === 'unknown' ? <MissingValue reason="not_known" /> : row.owner },
  { key: 'effect', label: 'If it fails', hideBelow: 1000, phone: 'start', phoneLabel: '', render: row => <>{effectLabel(row) === 'If it fails' ? <PhoneWords>If it fails:</PhoneWords> : null}{effectOnReaders(row.key)}</> },
]

function filtersOf(rows: readonly PipelineRow[]): FilterSpec {
  const owners = [...new Set(rows.map(({ owner }) => owner))].filter(owner => owner !== 'unknown').sort()
  return {
    search: { param: 'q', label: 'Filter pipelines', placeholder: 'Name or key' },
    selects: [{ param: 'owner', label: 'Owner', options: [{ value: '', label: 'Any' }, ...owners.map(owner => ({ value: owner, label: owner }))] }],
    segments: { param: 'view', label: 'Show', options: [{ value: 'all', label: 'All', count: rows.length }, { value: 'attention', label: 'Needs attention', count: rows.filter(row => classify(row).group === 'attention').length }] },
  }
}

/** `selected`: the key in the address. One that names no pipeline is said, and opens nothing. */
export default function PipelineList({ answer, now, selected }: { answer: OpsPipelines; now: string; selected: string | null }) {
  const rows = listOrder(answer.pipelines), unknownKey = Boolean(selected) && !rows.some(({ key }) => key === selected)
  return (
    <ListPage
      caption="Pipelines by health" rows={rows} rowKey={row => row.key} columns={pipelineColumns(now)} groups={listGroups(rows)} groupOf={row => classify(row).group}
      filters={filtersOf(rows)} facets={row => ({ text: `${pipelineName(row.key)} ${row.key}`, values: { owner: row.owner, view: classify(row).group === 'attention' ? ['all', 'attention'] : ['all'] } })}
      panel={row => <PipelinePanel row={row} answer={answer} now={now} />} openFirst={unknownKey ? null : order(rows)[0]?.key ?? null}
      notices={<>
        <PhoneReading readAt={answer.generated_at} now={now} />
        {unknownKey ? <><ForgetSelected /><PromptPanel size="line" tone="warning" title="No pipeline has that key." /></> : null}
        <StuckLines answer={answer} now={now} />
        <SourceLines answer={answer} />
      </>}
      empty={<PromptPanel tone="empty" label="Pipelines" title="No pipelines" />} noMatch={{ title: 'No pipeline matches' }}
      footer={<NotInThisList answer={answer} now={now} />}
    />
  )
}
