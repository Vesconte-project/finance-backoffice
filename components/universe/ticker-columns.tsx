import MissingValue from '@/components/ui/MissingValue'
import type { Column } from '@/components/ui/table-view'
import { domainLabel, LIST_DOMAINS, type Ticker, type tickerCounts } from '@/lib/universe/tickers'
import { CoverageCell } from './TickerPanel'
import styles from './Universe.module.css'

const WIDTHS = [98, 98, 98, 90, 108]

/** `counts` is null while the list is read, and `sortable` false when the backend pages it. */
export function tickerColumns({ counts, sortable, now }: { counts: ReturnType<typeof tickerCounts>['domains'] | null; sortable: boolean; now: string }): Column<Ticker>[] {
  return [
    { key: 'symbol', label: 'Symbol', width: 96, mono: true, strong: true, rowHeader: true, sortable, phone: 'title', render: ticker => <span className={styles.whole}>{ticker.symbol}</span> },
    { key: 'company', label: 'Company', sortable, phone: 'end', phoneLabel: '', render: ({ name, nameMissing, registry }) => <span className={styles.company}>
      <span className={styles.name}>{name ?? <MissingValue reason={nameMissing} />}</span>
      {registry ? <span className={styles.aside}>{registry}</span> : null}
    </span> },
    { key: 'exchange', label: 'Exchange', width: 94, hideBelow: 840, muted: true, sortable, phone: 'hidden',
      render: ({ exchange, exchangeMissing }) => exchange ? <span className={exchange.code ? styles.mono : undefined}>{exchange.text}</span> : <MissingValue reason={exchangeMissing} /> },
    ...LIST_DOMAINS.map((domain, index): Column<Ticker> => {
      const count = counts?.[domain]
      return { key: domain, label: domainLabel(domain), width: WIDTHS[index], mono: true, hideBelow: index === 4 ? 720 : undefined, phone: 'strip',
        // The cut list has no counts at all.
        note: counts === null ? undefined : count ? <>{count.covered}<small> of {count.total}</small></> : <span className={styles.stacked}>Not known</span>,
        render: ({ coverage }) => <span className={styles.stacked}><CoverageCell domain={coverage.domains[domain]} now={now} /></span> }
    }),
  ]
}
