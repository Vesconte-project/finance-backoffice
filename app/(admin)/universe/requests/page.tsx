import { redirect } from 'next/navigation'
import { ShellData } from '@/components/shell/ShellContext'
import LinkButton, { TextLink } from '@/components/ui/LinkButton'
import ListPage from '@/components/ui/ListPage'
import Pagination from '@/components/ui/Pagination'
import PromptPanel from '@/components/ui/PromptPanel'
import FollowedRequest from '@/components/universe/FollowedRequest'
import FollowPlace from '@/components/universe/FollowPlace'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import { requestColumns } from '@/components/universe/request-columns'
import RequestPanel from '@/components/universe/RequestPanel'
import { OPERATIONS } from '@/lib/admin-api/operations'
import { requireAdminUser } from '@/lib/admin-auth'
import { parseTickerRequests } from '@/lib/answers/tickers-requests'
import { INVALID_CURSOR, readState, type ReadFailure } from '@/lib/ops/read'
import { answerSource } from '@/lib/ops/sources'
import { environmentName } from '@/lib/ui/environment'
import { CURSOR_PARAM } from '@/lib/ui/pagination'
import { changedSearch, type ParamChanges } from '@/lib/ui/url'
import type { Params } from '@/lib/universe/address'
import { readFollowed } from '@/lib/universe/registry'
import { cleanRequestsAddress, readRequestsAddress, requestFilters, requestsQuery, SEARCH_MAX, type RequestsAddress } from '@/lib/universe/requests'

export const metadata = { title: 'Requests' }

const PATH = '/universe/requests'

export default async function RequestsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [, params] = [await requireAdminUser(), await searchParams]
  const asked = readRequestsAddress(params), { view, overdue, values } = asked
  const tooLong = values.q.length > SEARCH_MAX
  const before = new Date().toISOString()
  const [reading, followed] = await Promise.all([
    tooLong ? null : readState('tickers.requests', { query: requestsQuery(asked) }, parseTickerRequests), asked.follow ? readFollowed([asked.follow]) : null])
  const now = new Date().toISOString()
  const page = reading?.state === 'ok' ? reading.data : null
  const rows = page?.items ?? []
  // With a failed reading the address stays, so that it can be read again.
  const clean = cleanRequestsAddress(params, asked, page && !rows.some(({ registry_key }) => registry_key === asked.selected) ? null : asked.selected)
  if (clean) redirect(clean)

  const without = (changes: ParamChanges) => `${PATH}${changedSearch(cleanSearch(params), changes)}`
  // A backend that does not judge the reviews ignores the filter and answers with every suspended ticker.
  const judged = page === null || page.evaluated_at !== undefined
  const failed = tooLong ? <PromptPanel tone="warning" label="Too long" title={`Use up to ${SEARCH_MAX} characters.`} />
    : reading && reading.state !== 'ok' ? failure(reading, without({ [CURSOR_PARAM]: null, selected: null }))
      : rows.length || asked.cursor ? undefined : nothing(asked, judged)
  const following = followed && asked.follow ? { reading: followed, closeHref: without({ follow: null }) } : null
  return <FollowPlace>
    {reading ? <ShellData sources={[answerSource('requests', 'Requests', reading)]} /> : null}
    <WaitAndRead readings={reading ? [reading] : []} />
    <ListPage
      mode="server" caption="Ticker requests, last change first" columns={requestColumns(view, now)} rows={rows} rowKey={entry => entry.registry_key} rowHref={({ normalized_symbol }) => normalized_symbol ? `/tickers/${encodeURIComponent(normalized_symbol)}` : undefined}
      openFirst={rows[0]?.registry_key} filters={requestFilters({ view, review: page && judged })} failed={failed}
      panel={entry => <RequestPanel entry={entry} permission={OPERATIONS['tickers.remove'].permissions.join(', ')} environment={environmentName()} readAt={page?.evaluated_at ?? before} now={now} followed={following && entry.registry_key === asked.follow ? following : undefined} />}
      notices={following || (view === 'suspended' && !judged) ? <>
        {following && asked.follow ? <FollowedRequest registryKey={asked.follow} place="list" {...following} now={now} /> : null}
        {view === 'suspended' && !judged ? <PromptPanel size="line" tone="empty" title="The Review overdue filter is not on this backend yet." description={overdue ? 'Every suspended ticker is listed.' : undefined} /> : null}
      </> : undefined}
      footer={<Pagination mode="cursor" nextCursor={page?.next_cursor ?? null} note={<>A request that failed before reaching the registry is not listed. See <TextLink href="/operations/runs">Runs</TextLink>.</>} />}
      empty={<PromptPanel tone="empty" label="Empty" title="No open requests" description="No ticker in the registry is pending or rejected." />}
    />
  </FollowPlace>
}

const cleanSearch = (params: Params) => changedSearch('', Object.fromEntries(Object.entries(params).map(([name, value]) => [name, value ?? null])))

function failure(reading: ReadFailure, newest: string) {
  return reading.state === 'invalid' && (reading.message === INVALID_CURSOR || /^cursor /.test(reading.message ?? ''))
    ? <PromptPanel tone="warning" label="Old link" title="This page link no longer works" action={<LinkButton href={newest}>Go to the newest</LinkButton>} />
    : <Unread form="page" name="Requests" reading={reading} clearHref={PATH} />
}

/** The list was read and has nothing. Undefined: the list says it by itself. */
function nothing({ view, overdue, values }: RequestsAddress, judged: boolean) {
  if (values.q || values.region) return <PromptPanel tone="empty" label="No match" title="No requests match" description="A request that failed before reaching the registry is not listed." action={<LinkButton href={PATH}>Clear filters</LinkButton>} />
  if (view === 'suspended') return overdue && judged
    ? <PromptPanel tone="empty" label="Empty" title="No overdue reviews" description="Every suspended ticker has a later review date." />
    : <PromptPanel tone="empty" label="Empty" title="No suspended tickers" description="No ticker in the registry is suspended." />
  if (view === 'active') return <PromptPanel tone="warning" label="Check" title="No active tickers" description="No ticker in the registry is active. Check permissions." />
  return view === 'all' ? <PromptPanel tone="warning" label="Check" title="The registry returned no tickers" description="Check permissions." /> : undefined
}
