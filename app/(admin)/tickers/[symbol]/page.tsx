import { Suspense, type ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { ShellData } from '@/components/shell/ShellContext'
import MessageScreen from '@/components/shell/MessageScreen'
import ClosePart, { closeTitle } from '@/components/tickers/ClosePart'
import CoveragePart from '@/components/tickers/CoveragePart'
import { RelationsPart, TimelinePart } from '@/components/tickers/HistoryParts'
import IdentityPart from '@/components/tickers/IdentityPart'
import TickerHeader from '@/components/tickers/TickerHeader'
import TickerSection from '@/components/tickers/TickerSection'
import styles from '@/components/tickers/Tickers.module.css'
import LinkButton from '@/components/ui/LinkButton'
import ObjectPage from '@/components/ui/ObjectPage'
import PageSection from '@/components/ui/PageSection'
import PromptPanel from '@/components/ui/PromptPanel'
import Skeleton from '@/components/ui/Skeleton'
import ReadAgain from '@/components/ui/ReadAgain'
import Unread from '@/components/ui/Unread'
import { isPermitted, OPERATIONS } from '@/lib/admin-api/operations'
import { requireAdminUser } from '@/lib/admin-auth'
import type { ReadFailure } from '@/lib/ops/read'
import { answerSource } from '@/lib/ops/sources'
import { changedSearch } from '@/lib/ui/url'
import { first, type Params } from '@/lib/universe/address'
import { existence, readTicker, suspensionLine, symbolOf, symbolRefused, type TickerReadings } from '@/lib/universe/ticker'
import { readSection } from '@/lib/universe/ticker-section'
import { cleanTabAddress, readSectionAddress, tabOf } from '@/lib/universe/ticker-tabs'
import { tickerHref } from '@/lib/universe/tickers'

type Props = { params: Promise<{ symbol: string }>; searchParams: Promise<Params> }

export const generateMetadata = async ({ params }: Props) => ({ title: symbolOf((await params).symbol).symbol })

const REPAIR = 'data-ops.jobs.create'

export default async function TickerPage({ params, searchParams }: Props) {
  const [admin, { symbol: segment }, search] = [await requireAdminUser(), await params, await searchParams]
  const { symbol, readable } = symbolOf(segment)
  if (!readable) return <Refused />
  const tab = tabOf(search)
  if (tickerHref(symbol) !== tickerHref(decoded(segment))) redirect(`${tickerHref(symbol)}${changedSearch('', Object.fromEntries(Object.entries(search).map(([name, value]) => [name, value ?? null])))}`)
  const clean = cleanTabAddress(symbol, tab, search)
  if (clean) redirect(clean)

  const date = new Date(), now = date.toISOString()
  const address = tab === 'overview' ? null : readSectionAddress(tab, search)
  const [readings, section] = await Promise.all([readTicker(symbol, date), tab !== 'overview' && address ? readSection(tab, symbol, address) : null])
  const found = existence(readings)
  if (found.state === 'refused' || (section && symbolRefused(section.reading))) return <Refused />
  const shell = <ShellData sources={sourcesOf(readings)} />
  if (found.state === 'absent') return <>{shell}<Message title={`No ticker ${symbol}`} description="It is not in the registry or the tracked list." /></>
  if (found.state === 'unchecked') return <>{shell}<Unchecked symbol={symbol} {...found} /></>

  const header = <TickerHeader symbol={symbol} tab={tab} readings={readings} repair={isPermitted(REPAIR, admin.permissions) ? null : OPERATIONS[REPAIR].permissions.join(', ')} now={now} />
  const notices = noticesOf(symbol, readings, now)
  if (section && address) return <>{shell}<div className={styles.view}>{header}{notices ? <div data-notices>{notices}</div> : null}<TickerSection section={section} address={address} symbol={symbol} now={now} /></div></>
  return <>{shell}<ObjectPage
    header={header} notices={notices} asideLabel="Identity and relations"
    aside={<>
      <IdentityPart readings={readings} />
      <Suspense fallback={<Waiting title="Relations" />}><RelationsPart symbol={symbol} readings={readings} now={now} /></Suspense>
    </>}
  >
    <Suspense fallback={<Waiting title={closeTitle(readings)} />}><ClosePart symbol={symbol} readings={readings} now={now} /></Suspense>
    <CoveragePart symbol={symbol} tracked={readings.tracked} now={now} />
    <Suspense fallback={<Waiting title="Timeline" />}><TimelinePart symbol={symbol} cursor={first(search.cursor)} now={now} /></Suspense>
  </ObjectPage></>
}

const decoded = (segment: string) => { try { return decodeURIComponent(segment) } catch { return segment } }

// A ticker without a summary was still answered.
const sourcesOf = ({ summary, registry, tracked, index, entity, sessions }: TickerReadings) => [
  answerSource('summary', 'Summary', summary.state === 'not_found' ? { state: 'ok', data: null } : summary), answerSource('registry', 'Registry', registry), answerSource('coverage', 'Coverage', tracked),
  answerSource('ticker-sessions', 'Price sessions', sessions), answerSource('names', 'Names', index), answerSource('entity', 'Entities', entity)]

function noticesOf(symbol: string, readings: TickerReadings, now: string): ReactNode {
  const { summary } = readings, suspended = suspensionLine(readings, now)
  const unread = summary.state === 'ok' ? null : summary.state === 'not_found' ? <PromptPanel size="line" tone="empty" title={`No summary has been built for ${symbol}.`} /> : <Unread form="line" name="Ticker summary" reading={summary} />
  return suspended || unread ? <>
    {suspended ? <PromptPanel size="line" tone="warning" mark="partial" title={suspended.text} description={suspended.overdue ? 'Review overdue.' : undefined} /> : null}
    {unread}
  </> : null
}

const Waiting = ({ title }: { title: string }) => <PageSection title={title}><div aria-busy="true"><Skeleton width="long" /></div></PageSection>

const Message = ({ title, description }: { title: string; description: string }) =>
  <MessageScreen><PromptPanel tone="empty" icon="minus" label="Ticker" headingLevel={1} title={title} description={description} action={<LinkButton href="/universe">Go to Universe</LinkButton>} /></MessageScreen>

// Not "no such ticker", and asking again gives the same.
const Refused = () => <Message title="This symbol can't be read here" description="The ticker reads do not accept this symbol. It may still exist." />

function Unchecked({ symbol, failed, notServed }: { symbol: string; failed: ReadFailure | null; notServed: string[] }) {
  if (failed?.state === 'no_permission' || failed?.state === 'rate_limited' || (failed?.state === 'unavailable' && failed.listing)) return <MessageScreen><Unread form="page" name={symbol} reading={failed} headingLevel={1} /></MessageScreen>
  return <MessageScreen><PromptPanel tone="error" label="Ticker" headingLevel={1} title={`${symbol} could not be checked`} description={notServed.length ? `It may exist. Not on this backend yet: ${notServed.join(', ')}.` : 'It may exist. Not every list was read.'} action={<ReadAgain>Try again</ReadAgain>} secondary={<LinkButton href="/universe">Go to Universe</LinkButton>} /></MessageScreen>
}
