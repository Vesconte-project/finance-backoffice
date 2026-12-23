import PromptPanel from '@/components/ui/PromptPanel'
import MissingValue from '@/components/ui/MissingValue'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import { toColumnViews, toRowViews, type Column } from '@/components/ui/table-view'
import { groupName } from '@/lib/data/names'
import type { SettledPrices, TechnicalCoverage } from '@/lib/data/quality'
import { sessionRows, type SessionRow } from '@/lib/data/quality-view'
import ClearButton from './ClearButton'
import NoRows from './NoRows'
import PagedTable, { type TableFilter } from './PagedTable'
import SessionPanel from './SessionPanel'
import styles from './Data.module.css'

const ALL = ''
export const exchangeFilter = ({ exchanges }: TechnicalCoverage): TableFilter => ({
  param: 'exchange', label: 'Exchange', options: [{ value: ALL, label: 'All' }, ...exchanges.map(({ group }) => ({ value: group, label: groupName(group).text }))],
})

const GroupName = ({ group }: { group: string }) => {
  const { text, code } = groupName(group)
  return code ? <span className={styles.mono}>{text}</span> : text
}
const State = ({ view }: Pick<SessionRow, 'view'>) => 'word' in view ? <span className={styles.muted}>{view.word}</span> : <StatusBadge {...view} />
const countsLine = ({ state, expected, usablePrice, written }: SessionRow) =>
  state === 'judged' ? `Expected ${expected ?? 'not known'}, usable ${usablePrice ?? 'not known'}, written ${written ?? 'not known'}` : 'Counts not known'

export default function Sessions({ coverage, now }: { coverage: TechnicalCoverage; now: string }) {
  const columns: Column<SessionRow>[] = [
    { key: 'exchange', label: 'Exchange', phone: 'title', render: ({ group }) => <GroupName group={group} /> },
    { key: 'session', label: 'Session', width: 76, phone: 'start', render: ({ date }) => <Timestamp value={date} format="day" now={now} /> },
    // The three counts are one line on the phone.
    { key: 'counts', label: 'Expected', width: 104, align: 'end', mono: true, phone: 'start', render: item => (
      <><span className={styles.onPhone}>{countsLine(item)}</span><span className={styles.offPhone}>{item.expected ?? <NotKnown />}</span></>
    ) },
    { key: 'usable', label: 'Usable price', width: 112, align: 'end', mono: true, phone: 'hidden', render: ({ usablePrice }) => usablePrice },
    { key: 'written', label: 'Written', width: 100, align: 'end', mono: true, phone: 'hidden', hideBelow: 640, render: ({ written }) => written },
    { key: 'state', label: 'State', width: 104, phone: 'badge', render: ({ view }) => <State view={view} /> },
  ]
  const { build, unrecognizedGroups } = coverage, sessions = sessionRows(coverage)
  return (
    <>
      {build.settlement === 'ok' ? null : <PromptPanel size="line" tone="warning" title="The build did not check which sessions were provisional." />}
      {build.newerWithoutCoverage === null ? null : <PromptPanel size="line" tone="warning" title="A newer build has no coverage recorded." />}
      {/* Without a filter in the way, an answer without sessions is one that should have some. */}
      {sessions.length === 0 ? <NoRows title="No rows were returned" /> : <PagedTable
        caption="Coverage of each exchange and session, the newest session first" selectable filter={exchangeFilter(coverage)}
        columns={toColumnViews(columns)}
        rows={toRowViews({ columns, rows: sessions, rowKey: ({ key }) => key }, ({ group }) => ({ values: { exchange: group } }))}
        empty={<PromptPanel tone="empty" label="No match" title="No sessions for this exchange" action={<ClearButton params={['exchange']} />} />}
      />}
      <p className={styles.note}>Expected means companies with a recent price, not the whole universe. Usable price leaves out companies with an invalid price in their history.</p>
      <p className={styles.note}>An exchange that is missing here, or only shows Not judged, may still have a problem. See Groups not judged and Active tickers with a price.</p>
      {unrecognizedGroups === 0 ? null : <p className={styles.note}>{unrecognizedGroups === null ? 'Unread groups: Not known.' : `${unrecognizedGroups} ${unrecognizedGroups === 1 ? 'group' : 'groups'} could not be read.`}</p>}
    </>
  )
}

const NotKnown = () => <MissingValue reason="not_known" />

/** The detail of each session, by row key. Drawn in the browser, because only one of them is ever open. */
export function sessionPanels({ coverage, settled, now }: { coverage: TechnicalCoverage; settled: SettledPrices | null; now: string }) {
  return Object.fromEntries(sessionRows(coverage).map(row => {
    const exchange = settled?.exchanges.find(({ mic }) => row.group === `mic:${mic}`)
    return [row.key, <SessionPanel key={row.key} row={row} lastSettled={exchange?.session} now={now} />]
  }))
}
