import type { ReactNode } from 'react'
import ReadFailurePanel from '@/components/universe/ReadFailurePanel'
import LinkButton from '@/components/ui/LinkButton'
import ListPage from '@/components/ui/ListPage'
import Pagination from '@/components/ui/Pagination'
import PromptPanel from '@/components/ui/PromptPanel'
import type { Column } from '@/components/ui/table-view'
import type { Section } from '@/lib/universe/ticker-answers'
import type { SectionReading } from '@/lib/universe/ticker-section'
import { hasDate, LIMITS, SECTIONS, sectionFilters, tabHref, type SectionAddress, type SectionId } from '@/lib/universe/ticker-tabs'
import type { ReadState } from '@/lib/ops/read'
import DateFilter from './DateFilter'
import { sectionColumns } from './section-columns'
import SectionPanel, { type SectionItem } from './SectionPanel'
import styles from './Tickers.module.css'

type Props = { section: SectionReading; address: SectionAddress; symbol: string; now: string }

/** One of the five lists of a ticker. */
export default function TickerSection({ section, address, symbol, now }: Props) {
  const columns = sectionColumns(now), shared = { address, symbol }
  const panel = (item: SectionItem) => <SectionPanel item={item} symbol={symbol} now={now} />
  switch (section.tab) {
    case 'metrics': return <SectionList {...shared} {...section} columns={columns.metrics} choice={row => row.metric} panel={row => panel({ tab: 'metrics', row })} />
    case 'statements': return <SectionList {...shared} {...section} columns={columns.statements} panel={row => panel({ tab: 'statements', row })} />
    case 'filings': return <SectionList {...shared} {...section} columns={columns.filings} choice={row => row.form} panel={row => panel({ tab: 'filings', row })} />
    case 'earnings': return <SectionList {...shared} {...section} columns={columns.earnings} choice={row => row.period} panel={row => panel({ tab: 'earnings', row })} />
    case 'actions': return <SectionList {...shared} {...section} columns={columns.actions} panel={row => panel({ tab: 'actions', row })} />
  }
}

type ListProps<Row> = Omit<Props, 'section' | 'now'> & {
  tab: SectionId; reading: ReadState<Section<Row>>; columns: Column<Row & { key: string }>[]
  /** The value that a filter without a closed list can ask for. */
  choice?: (row: Row) => string | null
  panel: (row: Row) => ReactNode
}

function SectionList<Row>({ tab, address, symbol, reading, columns, choice, panel }: ListProps<Row>) {
  const { name, oldPage, empty } = SECTIONS[tab], limit = LIMITS[tab]
  const rows = reading.state === 'ok' ? reading.data.rows : [], cut = reading.state === 'ok' && reading.data.cut
  const clear = <LinkButton href={tabHref(symbol, tab)}>Clear filters</LinkButton>
  const failed = reading.state === 'not_served'
    ? <PromptPanel tone="empty" icon="minus" label="Not served" title="Not on this backend yet" description={`This backend does not serve the ${name.toLowerCase()} of one ticker here.`} action={<LinkButton href={oldPage}>Open the old page</LinkButton>} />
    : reading.state !== 'ok' ? <ReadFailurePanel failure={reading} name={name} clear={clear} />
      // Here and not in `empty`: the list does not know the date filter, and would call the history a filter.
      : rows.length ? undefined : address.filtered ? <PromptPanel tone="empty" label="No match" title="Nothing matches" action={clear} />
        : <PromptPanel tone="empty" label="Empty" title={`No ${name.toLowerCase()} stored`} description={empty(symbol)} />
  const notes = tab === 'earnings' ? ['Currency not recorded for these amounts.', ...(address.values.show === 'latest' ? ['Latest known values, not point in time.'] : [])] : []
  return (
    <div className={styles.rows}>
      <ListPage
        mode="server" density={28} caption={`${name} of ${symbol}`} columns={columns} rows={rows} rowKey={row => row.key} panel={panel} failed={failed}
        filters={sectionFilters(tab, address, choice ? rows.map(choice) : [])} toolbarActions={hasDate(tab) ? <DateFilter /> : undefined}
        notices={cut ? <PromptPanel size="line" tone="warning" title={`The list is cut at ${limit.toLocaleString('en-US')} rows.`} description="Narrow the filters." />
          : rows.length >= limit ? <PromptPanel size="line" tone="warning" title="More may exist." description="Narrow the filters." /> : undefined}
        footer={rows.length ? <Pagination mode="cut" count={rows.length} limit={limit} note={notes.length ? notes.join(' ') : undefined} /> : undefined}
        empty={null}
      />
    </div>
  )
}
