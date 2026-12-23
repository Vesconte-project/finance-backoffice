import { Suspense } from 'react'
import { TextLink } from '@/components/ui/LinkButton'
import MissingValue from '@/components/ui/MissingValue'
import RowList, { type RowListItem } from '@/components/ui/RowList'
import Skeleton from '@/components/ui/Skeleton'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import type { OpsPipelines } from '@/lib/answers/ops-pipelines'
import { newNotCovered } from '@/lib/operations/list'
import { NOT_SERVED } from '@/lib/operations/panel'
import { readAtlas } from '@/lib/operations/readings'
import AtlasWeek from './Atlas'
import styles from './NotInThisList.module.css'

async function Atlas({ now }: { now: string }) {
  const atlas = await readAtlas()
  return (
    <>
      <RowList items={[{ label: 'Weekly Atlas', href: '/data/atlas', value: <AtlasWeek reading={atlas} now={now} /> }]} />
      {atlas.state === 'ok' ? null : <div data-notices><Unread form="line" name="Weekly Atlas" reading={atlas} /></div>}
    </>
  )
}

function Research({ publication, now }: { publication: OpsPipelines['research_publication']; now: string }) {
  if (!publication) return <MissingValue reason="not_available" label={NOT_SERVED} />
  const { status, first_published_at: at, cutoff } = publication
  if (status === 'none_recorded') return <span className={styles.muted}>None recorded</span>
  if (status !== 'published' || !at) return <MissingValue reason="not_known" />
  return <span>Last publication with new data <Timestamp value={at} format="day" now={now} />, data to <Timestamp value={cutoff} format="day" now={now} /></span>
}

/** What runs, or should, and the list above does not watch. `answer`: null when it was not read. */
export default function NotInThisList({ answer, now }: { answer: OpsPipelines | null; now: string }) {
  const items: RowListItem[] = [
    { label: 'Research dataset', value: answer ? <Research publication={answer.research_publication} now={now} /> : null },
    { label: 'On-demand flows', value: <TextLink href="/operations/runs">See Runs</TextLink> },
    { label: 'Host timers', value: null, missing: 'not_read' }, { label: 'Alerts', value: null, missing: 'not_read' },
    ...(answer ? newNotCovered(answer) : []).map(code => ({ key: code, label: 'Also not covered', value: <span className={styles.code}>{code}</span> })),
  ]
  return (
    <section className={styles.strip} aria-label="Not in this list">
      <h2 className={styles.title}>Not in this list</h2>
      <Suspense fallback={<div className={styles.wait} aria-busy="true"><Skeleton width="medium" /></div>}><Atlas now={now} /></Suspense>
      <RowList items={items} />
    </section>
  )
}
