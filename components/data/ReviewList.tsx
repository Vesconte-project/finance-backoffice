import type { ReactNode } from 'react'
import FactList from '@/components/ui/FactList'
import ListPage from '@/components/ui/ListPage'
import MissingValue from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Unread from '@/components/ui/Unread'
import type { Column } from '@/components/ui/table-view'
import { sourceName, stateName, type Published, type Reviews, type ReviewRow, type SourceRow } from '@/lib/data/entities'
import type { ReadState } from '@/lib/ops/read'
import type { FilterSpec } from '@/lib/ui/filters'
import BatchPages, { pageOf } from './BatchPages'
import NotPublished from './NotPublished'
import styles from './Data.module.css'

type ListProps = { filters: FilterSpec; actions: ReactNode; offset: number }
const orNotRecorded = (value: ReactNode) => value ?? <MissingValue reason="not_recorded" />

// The backend looks for the candidate, the confidence and the state where this queue does not keep
// them, and a confidence of 0 arrives as null too. A null here does not say that nothing was recorded.
const reviewState = (state: string | null) => state === null ? null : stateName(state) ?? <StatusBadge status="unknown" />

const REVIEW: Column<ReviewRow>[] = [
  { key: 'symbol', label: 'Symbol', width: 110, mono: true, strong: true, phone: 'title', render: ({ symbol }) => symbol },
  { key: 'candidate', label: 'Candidate', phone: 'start', render: ({ name }) => name },
  { key: 'lei', label: 'LEI', width: 170, mono: true, phone: 'start', phoneLabel: 'LEI', hideBelow: 1000, render: ({ lei }) => orNotRecorded(lei) },
  { key: 'reason', label: 'Reason', width: 224, mono: true, phone: 'start', render: ({ reason }) => orNotRecorded(reason) },
  { key: 'confidence', label: 'Confidence', width: 132, align: 'end', mono: true, phone: 'start', phoneLabel: 'Confidence', hideBelow: 840, render: ({ confidence }) => confidence },
  { key: 'state', label: 'State', width: 140, phone: 'badge', render: ({ state }) => reviewState(state) },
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
      rows={pageOf(rows, offset)} rowKey={({ index, symbol }) => `${index} ${symbol}`} panel={row => <ReviewPanel row={row} />} failed={failed} empty={null}
      footer={<BatchPages batchId={read?.batchId ?? null} offset={offset} total={rows.length} />}
    />
  )
}

/** The whole of what the table cuts or leaves out. */
const ReviewPanel = ({ row: { symbol, name, lei, reason, confidence, state } }: { row: ReviewRow }) => (
  <SidePanel title={symbol}>
    <PanelSection title="Review">
      <FactList items={[
        { label: 'Candidate', value: name }, { label: 'LEI', value: lei, copy: lei ?? undefined, mono: true, missing: 'not_recorded' },
        { label: 'Reason', value: reason, mono: true, missing: 'not_recorded' }, { label: 'Confidence', value: confidence, mono: true }, { label: 'State', value: reviewState(state) },
        ...(state !== null && !stateName(state) ? [{ label: 'State served', value: state, mono: true }] : []),
      ]} />
    </PanelSection>
  </SidePanel>
)

const counted = (key: 'expected' | 'found' | 'notFound' | 'errors' | 'gaps', label: string, phone: 'start' | 'end' = 'start'): Column<SourceRow> =>
  ({ key, label, width: 114, align: 'end', mono: true, phone, phoneLabel: label, render: row => row[key] })
const sourceState = (read: boolean) => read ? <span className={styles.muted}>Read</span> : <StatusBadge status="unknown" />
const SOURCES: Column<SourceRow>[] = [
  { key: 'source', label: 'Source', phone: 'title', render: ({ source }) => sourceName(source) },
  { key: 'state', label: 'State', width: 120, phone: 'badge', hideBelow: 840, render: ({ read }) => sourceState(read) },
  counted('expected', 'Expected'), counted('found', 'Found', 'end'), counted('notFound', 'Not found'), counted('errors', 'Errors', 'end'), counted('gaps', 'Gaps'),
]

const SourcePanel = ({ row: { source, read, expected, found, notFound, errors, gaps } }: { row: SourceRow }) => (
  <SidePanel title={sourceName(source)}>
    <PanelSection title="Listings">
      <FactList items={[
        { label: 'State', value: sourceState(read) },
        ...Object.entries({ Expected: expected, Found: found, 'Not found': notFound, Errors: errors, Gaps: gaps }).map(([label, value]) => ({ label, value, mono: true })),
      ]} />
    </PanelSection>
  </SidePanel>
)

/** What each outside source has answered for the tracked listings. */
export function SourceList({ sources, filters, actions }: Omit<ListProps, 'offset'> & { sources: ReadState<{ batchId: string | null; rows: SourceRow[] }> }) {
  const read = sources.state === 'ok' ? sources.data : null
  const failed = sources.state !== 'ok' ? <Unread name="Sources" reading={sources} />
    : read?.rows.length === 0 ? <PromptPanel tone="warning" label="No rows" title="No sources were returned" description="Check permissions." /> : null
  return (
    <ListPage
      mode="server" caption="Sources of the entities" filters={filters} toolbarActions={actions} columns={SOURCES} rows={read?.rows ?? []} rowKey={({ source }) => source} panel={row => <SourcePanel row={row} />}
      failed={failed} empty={null} footer={<BatchPages batchId={read?.batchId ?? null} offset={0} total={read?.rows.length ?? 0} />}
    />
  )
}
