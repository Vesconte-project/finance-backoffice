import { redirect } from 'next/navigation'
import { ShellData } from '@/components/shell/ShellContext'
import LinkButton from '@/components/ui/LinkButton'
import ListPage from '@/components/ui/ListPage'
import Pagination from '@/components/ui/Pagination'
import PromptPanel from '@/components/ui/PromptPanel'
import ReadAgain from '@/components/ui/ReadAgain'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import { tickerColumns } from '@/components/universe/ticker-columns'
import TickerPanel from '@/components/universe/TickerPanel'
import { isPermitted, OPERATIONS } from '@/lib/admin-api/operations'
import { requireAdminUser } from '@/lib/admin-auth'
import { parseCoverage } from '@/lib/answers/data-control-coverage'
import { parseTickerIndex } from '@/lib/answers/tickers-index'
import { readState } from '@/lib/ops/read'
import { answerSource } from '@/lib/ops/sources'
import { activeFilters } from '@/lib/ui/filters'
import type { Params } from '@/lib/universe/address'
import {
  cleanTickersAddress, domainList, filterTickers, isCut, joinNames, PAGE_SIZE, pageOffset, READ_LIMIT, readTickersAddress,
  tickerCounts, tickerFilters, unprovenDomains, unreadDomainsText, type Ticker,
} from '@/lib/universe/tickers'

export const metadata = { title: 'Tickers' }

const CAPTION = 'Tracked tickers, gaps first'
const REPAIR = 'data-ops.jobs.create'

export default async function TickersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [admin, params] = [await requireAdminUser(), await searchParams]
  const now = new Date().toISOString()
  const [all, index] = await Promise.all([readState('data-control.coverage', { query: { limit: READ_LIMIT } }, parseCoverage), readState('market.index', {}, parseTickerIndex)])
  const names = index.state === 'ok'
  const cut = all.state === 'ok' && isCut(all.data)
  const plain = tickerFilters({ names, cut })
  const asked = readTickersAddress(params, plain)
  const readPage = (offset: number) => readState('data-control.coverage', { query: { search: asked.values.q || null, limit: PAGE_SIZE, offset } }, parseCoverage)
  let paged = cut ? await readPage(pageOffset(asked.offset, Infinity)) : all
  // An address past the end shows the last page.
  if (cut && paged.state === 'ok' && !paged.data.rows.length && paged.data.total) paged = await readPage(pageOffset(asked.offset, paged.data.total))
  const sources = [answerSource('coverage', 'Coverage', paged), answerSource('names', 'Names', index)]
  const shell = <><ShellData sources={sources} /><WaitAndRead readings={[paged, index]} /></>

  if (paged.state !== 'ok') {
    return <>{shell}<ListPage
      mode="server" density={28} caption={CAPTION} columns={tickerColumns({ counts: null, sortable: false, now })} rows={[]} rowKey={({ symbol }) => symbol} filters={plain} empty={null}
      failed={<Unread form="page" name="Tickers" reading={paged} clearHref="/universe" />}
    /></>
  }

  const coverage = paged.data
  const found = cut ? joinNames(coverage.rows, index) : filterTickers(joinNames(coverage.rows, index), asked, plain)
  const total = cut ? coverage.total : found.length
  const offset = pageOffset(asked.offset, total)
  const rows = cut ? found : found.slice(offset, offset + PAGE_SIZE)
  const clean = cleanTickersAddress(params, plain, asked, { offset, selected: rows.some(({ symbol }) => symbol === asked.selected) ? asked.selected : null })
  if (clean) redirect(clean)

  const counts = tickerCounts(coverage)
  const unread = unreadDomainsText(coverage)
  const filtered = activeFilters(plain, asked.values).length > 0
  const unproven = cut ? [] : unprovenDomains(coverage, asked.values)
  const clear = <LinkButton href="/universe">Clear filters</LinkButton>
  // `failed` because the message of the list for a filter without rows cannot say this.
  const noMatch = rows.length || !filtered ? undefined
    : unproven.length ? <PromptPanel tone="warning" label="Not verified" title="No match is known" description={`${domainList(unproven)} could not be verified for every ticker.`} action={clear} />
      : <PromptPanel tone="empty" label="No match" title="No tickers match" action={clear} />
  const repair = isPermitted(REPAIR, admin.permissions) ? null : OPERATIONS[REPAIR].permissions.join(', ')
  return <>{shell}<ListPage<Ticker>
    mode="server" density={28} caption={asked.sort ? 'Tracked tickers' : CAPTION} columns={tickerColumns({ counts: cut ? null : counts.domains, sortable: !cut, now })}
    rows={rows} rowKey={({ symbol }) => symbol} rowHref={({ symbol }) => `/tickers/${encodeURIComponent(symbol)}`} openFirst={rows[0]?.symbol}
    filters={tickerFilters({ names, cut, counts })} failed={noMatch}
    panel={ticker => <TickerPanel ticker={ticker} open={ticker.symbol === asked.selected} repair={repair} now={now} />}
    notices={cut || unread || !names ? <>
      {cut ? <PromptPanel size="line" tone="warning" title={`Only the first ${READ_LIMIT.toLocaleString('en-US')} tickers were read.`} description="Search and pages still reach the others." /> : null}
      {unread ? <PromptPanel size="line" tone="warning" title={unread} action={<ReadAgain>Try again</ReadAgain>} /> : null}
      {names ? null : <PromptPanel size="line" tone="warning" title="Names and exchanges could not be read." description="Search works by symbol only." />}
    </> : undefined}
    footer={<Pagination mode="offset" offset={offset} limit={PAGE_SIZE} count={rows.length} total={total} note="Dates show the newest record known" />}
    empty={<PromptPanel tone="warning" label="Check" title="No tracked tickers" description="The tracked list was read and is empty. Check permissions." />}
  /></>
}
