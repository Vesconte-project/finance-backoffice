import PageSection from '@/components/ui/PageSection'
import PriceLine from '@/components/ui/PriceLine'
import PromptPanel from '@/components/ui/PromptPanel'
import SessionStrip, { SessionKey } from '@/components/ui/SessionStrip'
import { readState, type ReadState } from '@/lib/ops/read'
import { dayText, sessionsNote, sessionsView, tickerListing, WINDOW_DAYS, windowStart, type TickerReadings } from '@/lib/universe/ticker'
import { parseCloses, type Close } from '@/lib/universe/ticker-answers'
import Unread from '@/components/ui/Unread'
import styles from './Tickers.module.css'

export function closeTitle(readings: TickerReadings): string {
  const { currency, currencyMissing } = tickerListing(readings)
  return `Close, ${currency ?? (currencyMissing === 'not_known' ? 'currency not known' : 'currency not recorded')}`
}

/** The stored closes, with the sessions under them. Each one stays when the other is missing. */
export default async function ClosePart({ symbol, readings, now }: { symbol: string; readings: TickerReadings; now: string }) {
  const prices = await readState('tickers.ohlc', { params: { ticker: symbol }, query: { period_days: WINDOW_DAYS } }, parseCloses)
  const { summary, sessions } = readings, title = closeTitle(readings)
  const last = summary.state === 'ok' ? summary.data.lastPrice : null
  const closes = prices.state === 'ok' && prices.data.length ? prices.data : null
  const view = sessionsView({ sessions: sessions.state === 'ok' ? sessions.data : null, closes, mic: tickerListing(readings).mic, firstPrice: summary.state === 'ok' ? summary.data.firstPrice : null, now })
  const days = view?.days ?? [], highest = Math.max(...days.map(({ close }) => close ?? 0))
  return (
    <PageSection title={title} note={closes ? `Adjusted prices, ${sessionsNote(days)}` : undefined}>
      <div className={styles.stack}>
        {closes ? null : <NoPrices prices={prices} last={last} never={summary.state === 'ok' && last === null} now={now} />}
        {!days.length ? null : closes ? <PriceLine label={title} days={days} now={now} decimals={highest < 1 ? 4 : 2} />
          : <div><SessionStrip sessions={days} now={now} /><SessionKey sessions={days} /></div>}
        {sessions.state !== 'ok' ? <Unread form="line" name="Sessions" reading={sessions} />
          : view?.end ? <p className={styles.quiet}>Expected sessions not known after {dayText(view.end, now)}. The published calendar of this exchange ends there.</p>
          : days.length && !view?.proven ? <p className={styles.quiet}>Sessions could not be checked. The exchange calendar is not known.</p> : null}
      </div>
    </PageSection>
  )
}

/** `never`: the summary has no stored price at all. Without it only the window is known. */
function NoPrices({ prices, last, never, now }: { prices: ReadState<Close[]>; last: string | null; never: boolean; now: string }) {
  // The summary has a price of these days, so only the adjusted ones are missing.
  if (prices.state === 'ok' && last && last >= windowStart(now)) return <PromptPanel size="line" tone="warning" title={`No adjusted prices for the last ${WINDOW_DAYS} days.`} description={`The last price is from ${dayText(last, now)}.`} />
  if (prices.state === 'ok') return never ? <PromptPanel size="line" tone="empty" title="No prices stored" />
    : <PromptPanel size="line" tone="warning" title={`No prices stored in the last ${WINDOW_DAYS} days.`} description={last ? `The last one is from ${dayText(last, now)}.` : undefined} />
  if (prices.state === 'invalid' && prices.status === 409) return <PromptPanel size="line" tone="error" mark="failed" title="Adjusted prices can't be used." description="The stored input is not valid." />
  return <Unread form="line" name="Prices" reading={prices} />
}
