import MissingValue from '@/components/ui/MissingValue'
import type { Column } from '@/components/ui/table-view'
import Timestamp from '@/components/ui/Timestamp'
import type { TickerRequest } from '@/lib/answers/tickers-requests'
import { exchangeName, regionName, registryName } from '@/lib/ops/names'
import type { View } from '@/lib/universe/requests'
import NameText from './NameText'
import { ReasonText, ReviewBy } from './RequestPanel'
import styles from './Universe.module.css'

export function requestColumns(view: View, now: string): Column<TickerRequest>[] {
  const suspended = view === 'suspended'
  const status: Column<TickerRequest> = { key: 'status', label: 'Status', width: 130, phone: 'badge', render: entry => registryName(entry.status) }
  const region: Column<TickerRequest> = { key: 'region', label: 'Region', width: 96, hideBelow: 840, phone: 'hidden', render: entry => <NameText name={regionName(entry.region)} /> }
  const suspension: Column<TickerRequest>[] = [
    { key: 'since', label: 'Suspended since', width: 136, hideBelow: 840, mono: true, phone: 'hidden', render: entry => <Timestamp value={entry.suspended_at} format="day" now={now} missing="not_recorded" /> },
    { key: 'review', label: 'Review by', width: 212, mono: true, phone: 'end', phoneLabel: 'Review by', render: entry => <ReviewBy entry={entry} now={now} /> },
  ]
  return [
    { key: 'requested', label: 'Requested', width: 98, mono: true, hideBelow: 720, phone: 'hidden', render: entry => entry.input_symbol },
    { key: 'symbol', label: 'Symbol', width: 102, mono: true, strong: true, rowHeader: true, phone: 'title', render: entry => entry.normalized_symbol
      // The phone does not have the column that says what was asked for.
      ?? <><MissingValue reason="not_recorded" /><span className={styles.onPhone}>{entry.input_symbol}</span></> },
    { key: 'exchange', label: 'Exchange', width: 108, hideBelow: 640, phone: 'hidden', render: entry => <NameText name={exchangeName({ mic: entry.exchange_mic, exchange: entry.exchange })} /> },
    ...(suspended ? [] : [region, status]),
    { key: 'reason', label: 'Reason', phone: 'start', phoneLabel: '', render: entry => <ReasonText entry={entry} /> },
    ...(suspended ? suspension : []),
    { key: 'changed', label: 'Last change', width: 118, mono: true, hideBelow: suspended ? 1000 : undefined, phone: suspended ? 'hidden' : 'end', phoneLabel: '', render: entry => <Timestamp value={entry.updated_at} format="datetime" now={now} missing="not_recorded" /> },
  ]
}
