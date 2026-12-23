import MissingValue from '@/components/ui/MissingValue'
import PageSection from '@/components/ui/PageSection'
import type { DataOpsJob } from '@/lib/data-ops-jobs'
import { missingDataOf, withoutDataText } from '@/lib/data/jobs'
import TickerNames from './TickerNames'
import styles from './Data.module.css'

/** The names a job got nothing for, under each reason as the worker wrote it. Only for the page of the job, as its error. */
export default function NoData({ job }: { job: DataOpsJob }) {
  const missing = missingDataOf(job)
  if (missing === null) return null
  const { items, isSeries } = missing
  const reasons = [...new Set(items.map(({ reason }) => reason))]
  return (
    <PageSection title="No data">
      <p className={styles.result}>{withoutDataText(job)}</p>
      {reasons.map(reason => (
        <div key={reason ?? ''}>
          <p className={styles.note}>{reason === null ? <MissingValue reason="not_recorded" /> : <span className={styles.mono}>{reason}</span>}</p>
          <TickerNames series={isSeries} symbols={items.filter(item => item.reason === reason).map(({ name }) => name)} />
        </div>
      ))}
    </PageSection>
  )
}
