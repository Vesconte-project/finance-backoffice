import DataTable, { type Column } from '@/components/ui/DataTable'
import Timestamp from '@/components/ui/Timestamp'
import type { PriceDay } from '@/lib/data/quality'
import { dayNote, largestDay } from '@/lib/data/quality-view'
import { percent } from '@/lib/ui/scale'
import styles from './Data.module.css'

/** The days as they were read. The bar compares them and judges none. */
export default function PriceDays({ days, now }: { days: readonly PriceDay[]; now: string }) {
  const largest = largestDay(days)
  const columns: Column<PriceDay>[] = [
    { key: 'day', label: 'Day', width: 210, phone: 'title', render: day => {
      const note = dayNote(day)
      return <><Timestamp value={day.date} format="day" now={now} />{note ? <span className={styles.dayNote} data-muted={note.muted || undefined}>{note.text}</span> : null}</>
    } },
    { key: 'rows', label: 'Rows', width: 100, align: 'end', mono: true, phone: 'badge', render: day => day.rows },
    { key: 'bar', label: 'Compared with the largest day', phone: 'start', render: ({ rows }) => rows && largest ? <i className={styles.bar} style={{ width: percent(rows / largest) }} aria-hidden="true" /> : <span className={styles.noBar} aria-hidden="true">{' '}</span> },
  ]
  return (
    <>
      <div className={styles.days}><DataTable embedded density={28} caption="Price rows stored for each day, the newest first" columns={columns} rows={days} rowKey={({ date }) => date} empty={null} /></div>
      <p className={styles.note}>Prices on all exchanges together, last 14 days. A low day may be a holiday or a provisional session.</p>
    </>
  )
}
