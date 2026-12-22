import Pagination from '@/components/ui/Pagination'
import styles from './Data.module.css'

const PAGE_ROWS = 25
export const pageOf = <T,>(rows: readonly T[], offset: number): T[] => rows.slice(offset, offset + PAGE_ROWS)

/** The pages of a list that the server read whole, and the batch it comes from. */
export default function BatchPages({ batchId, offset, total }: { batchId: string | null; offset: number; total: number }) {
  return (
    <Pagination
      mode="offset" offset={offset} limit={PAGE_ROWS} count={Math.max(0, Math.min(PAGE_ROWS, total - offset))} total={total}
      note={batchId ? <>Batch <span className={styles.mono}>{batchId}</span></> : 'Batch not known'}
    />
  )
}
