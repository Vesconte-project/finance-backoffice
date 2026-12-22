import type { ReactNode } from 'react'
import ListPage from '@/components/ui/ListPage'
import MissingValue from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import StatusBadge from '@/components/ui/StatusBadge'
import type { Column } from '@/components/ui/table-view'
import { sourceName, stateName, type Published, type Reviews, type ReviewRow, type SourceRow } from '@/lib/data/entities'
import type { ReadState } from '@/lib/ops/read'
import type { FilterSpec } from '@/lib/ui/filters'
import BatchPages, { pageOf } from './BatchPages'
import NotPublished from './NotPublished'
import Unread from './Unread'
import styles from './Data.module.css'

type ListProps = { filters: FilterSpec; actions: ReactNode; offset: number }
const orNotRecorded = (value: ReactNode) => value ?? <MissingValue reason="not_recorded" />

const REVIEW: Column<ReviewRow>[] = [
  { key: 'symbol', label: 'Symbol', width: 110, mono: true, strong: true, phone: 'title', render: ({ symbol }) => symbol },
  { key: 'candidate', label: 'Candidate', phone: 'start', render: ({ name }) => orNotRecorded(name && <span title={name}>{name}</span>) },
  { key: 'lei', label: 'LEI', width: 170, mono: true, phone: 'start', phoneLabel: 'LEI', hideBelow: 840, render: ({ lei }) => orNotRecorded(lei) },
  { key: 'reason', label: 'Reason', width: 224, mono: true, phone: 'start', render: ({ reason }) => orNotRecorded(reason) },
  // A confidence of 0 arrives as null.
  { key: 'confidence', label: 'Confidence', width: 132, align: 'end', mono: true, phone: 'start', phoneLabel: 'Confidence', render: ({ confidence }) => orNotRecorded(confidence) },
  { key: 'state', label: 'State', width: 140, phone: 'badge', render: ({ state }) => state === null ? orNotRecorded(null) : stateName(state) ?? <StatusBadge status="unknown" /> },
]

/** Read only: the decisions are made elsewhere. */
export function ReviewList({ review, filters, actions, offset }: ListProps & { review: ReadState<Published<Reviews>> }) {
  const read = review.state === 'ok' && review.data.published ? review.data : null
  const rows = (read?.rows ?? []).map((row, index) => ({ ...row, index }))
  // The chosen view counts as a filter in the list, so what it says of an empty one is not used.
  const failed = review.state !== 'ok' ? <Unread name="Review queue" reading={review} /> : !read ? <NotPublished />
    : read.total === 0 ? <PromptPanel tone="empty" label="None" title="No reviews in the queue" /> : null
  return (
    <ListPage
      mode="server" caption="Listings whose company needs a review" filters={filters} toolbarActions={actions} columns={REVIEW}
      notices={read ? <>
        <p className={styles.listNote}>Decisions are not made here.</p>
        {read.total > rows.length ? <PromptPanel size="line" tone="warning" title={`Showing ${rows.length} of ${read.total}.`} /> : null}
      </> : undefined}
      rows={pageOf(rows, offset)} rowKey={({ index, symbol }) => `${index} ${symbol}`} failed={failed} empty={null}
      footer={<BatchPages batchId={read?.batchId ?? null} offset={offset} total={rows.length} />}
    />
  )
}

const counted = (key: 'expected' | 'found' | 'notFound' | 'errors' | 'gaps', label: string, phone: 'start' | 'end' = 'start'): Column<SourceRow> =>
  ({ key, label, width: 112, hideBelow: key === 'gaps' ? 840 : undefined, align: 'end', mono: true, phone, phoneLabel: label, render: row => row[key] })
const SOURCES: Column<SourceRow>[] = [
  { key: 'source', label: 'Source', phone: 'title', render: ({ source }) => sourceName(source) },
  { key: 'state', label: 'State', width: 120, phone: 'badge', render: ({ read }) => read ? <span className={styles.muted}>Read</span> : <StatusBadge status="unknown" /> },
  counted('expected', 'Expected'), counted('found', 'Found', 'end'), counted('notFound', 'Not found'), counted('errors', 'Errors', 'end'), counted('gaps', 'Gaps'),
]

/** What each outside source has answered for the tracked listings. */
export function SourceList({ sources, filters, actions }: Omit<ListProps, 'offset'> & { sources: ReadState<{ batchId: string | null; rows: SourceRow[] }> }) {
  const read = sources.state === 'ok' ? sources.data : null
  const failed = sources.state !== 'ok' ? <Unread name="Sources" reading={sources} />
    : read?.rows.length === 0 ? <PromptPanel tone="warning" label="No rows" title="No sources were returned" description="Check permissions." /> : null
  return (
    <ListPage
      mode="server" caption="Sources of the entities" filters={filters} toolbarActions={actions} columns={SOURCES} rows={read?.rows ?? []} rowKey={({ source }) => source}
      failed={failed} empty={null} footer={<BatchPages batchId={read?.batchId ?? null} offset={0} total={read?.rows.length ?? 0} />}
    />
  )
}
