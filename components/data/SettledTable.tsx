import DataTable, { type Column } from '@/components/ui/DataTable'
import PromptPanel from '@/components/ui/PromptPanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import { exchangeLabel } from '@/lib/data/names'
import type { SettledPrices } from '@/lib/data/quality'
import styles from './Data.module.css'

type Exchange = SettledPrices['exchanges'][number]

const leftOut = (count: number | null, what: string, one: string, many: string) =>
  count === 0 ? null : <p className={styles.note}>{count === null ? `${what}: Not known.` : `${count} active ${count === 1 ? one : many}.`}</p>

/** Active tickers on the last session that settled in each exchange. */
export default function SettledTable({ settled, now }: { settled: SettledPrices; now: string }) {
  const columns: Column<Exchange>[] = [
    { key: 'exchange', label: 'Exchange', phone: 'title', render: ({ mic }) => {
      const { text, code } = exchangeLabel(mic)
      return code ? <span className={styles.mono}>{text}</span> : text
    } },
    { key: 'session', label: 'Last settled session', width: 136, phone: 'badge', render: ({ session }) => session ? <Timestamp value={session} format="day" now={now} /> : <StatusBadge status="unknown" /> },
    { key: 'active', label: 'Active', width: 84, align: 'end', mono: true, phone: 'start', phoneLabel: 'Active', render: ({ active }) => active },
    { key: 'with', label: 'With price', width: 104, align: 'end', mono: true, phone: 'end', phoneLabel: 'With price', render: ({ withPrice }) => withPrice },
    { key: 'without', label: 'Without price', width: 92, align: 'end', mono: true, phone: 'start', phoneLabel: 'Without price', render: ({ withoutPrice }) => withoutPrice },
  ]
  return (
    <>
      <DataTable
        embedded caption="Active tickers with a price, by exchange calendar" columns={columns} rows={settled.exchanges} rowKey={({ mic }) => mic}
        empty={<PromptPanel tone="warning" label="No rows" title="No exchanges were returned" description="Check permissions." />}
      />
      {leftOut(settled.exchangeNotRecorded, 'Active tickers without an exchange', 'ticker has no exchange recorded', 'tickers have no exchange recorded')}
      {leftOut(settled.exchangeNotMapped, 'Active tickers without a known calendar', 'ticker has an exchange without a known calendar', 'tickers have an exchange without a known calendar')}
      {leftOut(settled.symbolNotRecorded, 'Active entries without a symbol', 'entry has no symbol recorded', 'entries have no symbol recorded')}
      <p className={styles.note}>A missing price is not always an error. Some listings are halted or new.</p>
    </>
  )
}
