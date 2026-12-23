import MissingValue from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import { toColumnViews, toRowViews, type Column } from '@/components/ui/table-view'
import { cutKey, cutView, inOrder, partName } from '@/lib/data/history-cut-view'
import type { HistoryCut } from '@/lib/data/history-cuts'
import { rangeText } from '@/lib/data/names'
import CutPanel from './CutPanel'
import PagedTable from './PagedTable'
import styles from './Data.module.css'

/** The starts of price history that were removed, the ones that wait for a decision first. `partial`: the backend left something out. */
export default function Cuts({ cuts, partial, now }: { cuts: readonly HistoryCut[]; partial: boolean; now: string }) {
  const broken = cuts.filter(({ malformed }) => malformed.length > 0)
  const columns: Column<HistoryCut>[] = [
    { key: 'ticker', label: 'Ticker', mono: true, strong: true, phone: 'title', render: ({ symbol }) => symbol },
    { key: 'removed', label: 'Removed', width: 236, mono: true, phone: 'start', render: ({ floor, restored }) => floor ? rangeText(floor.removed.from, floor.removed.to) : restored ? rangeText(restored.period.from, restored.period.to) : null },
    { key: 'rows', label: 'Rows', width: 84, align: 'end', mono: true, phone: 'end', phoneLabel: 'Rows', hideBelow: 640, render: ({ floor, restored }) => (floor ?? restored)?.rows.toLocaleString('en-US') },
    { key: 'asked', label: 'Last asked', width: 120, mono: true, phone: 'start', phoneLabel: 'Last asked', hideBelow: 840, render: ({ asked }) => asked ? <Timestamp value={asked.at} format="datetime" now={now} /> : <MissingValue reason="not_recorded" /> },
    { key: 'state', label: 'State', width: 196, phone: 'badge', render: cut => { const view = cutView(cut); return 'word' in view ? <span className={styles.muted}>{view.word}</span> : <StatusBadge {...view} /> } },
  ]
  return (
    <>
      {broken.map(({ symbol, malformed }) => <PromptPanel key={symbol} size="line" tone="warning" title={`${symbol} has a record that can’t be read.`} description={`${malformed.map(partName).join('. ')}.`} />)}
      {cuts.length === 0 ? partial ? null : <p className={styles.result}>No price history is cut.</p> : (
        <PagedTable caption="Cut price histories, the ones that wait for a decision first" selectable columns={toColumnViews(columns)} rows={toRowViews({ columns, rows: inOrder(cuts), rowKey: ({ symbol }) => cutKey(symbol) })} empty={null} />
      )}
      {partial && broken.length === 0 ? <p className={styles.note}>At least one cut is not listed. Its ticker is not known.</p> : null}
      <p className={styles.note}>The start of a price history is cut when its prices are wrong. Later loads do not bring it back.</p>
    </>
  )
}

/** The detail of each cut, by row key. */
export const cutPanels = (cuts: readonly HistoryCut[], rest: { environment: string | null; readAt: string; now: string }) =>
  Object.fromEntries(cuts.map(cut => [cutKey(cut.symbol), <CutPanel key={cut.symbol} cut={cut} {...rest} />]))
