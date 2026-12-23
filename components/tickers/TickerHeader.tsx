import Button from '@/components/ui/Button'
import LinkButton, { TextLink } from '@/components/ui/LinkButton'
import ObjectHeader from '@/components/ui/ObjectHeader'
import { siteTickerUrl } from '@/lib/ops/names'
import type { StatusView } from '@/lib/ui/status'
import { onlyEntry, registryState, tickerListing, tickerName, tickerStatuses, type TickerReadings } from '@/lib/universe/ticker'
import { tabHref, TABS, type TabId } from '@/lib/universe/ticker-tabs'
import { isRepairable, repairHref } from '@/lib/universe/tickers'
import styles from './Tickers.module.css'

type Props = { symbol: string; tab: TabId; readings: TickerReadings; /** The permission a repair needs, when this administrator does not have it. */ repair: string | null; now: string }

export default function TickerHeader({ symbol, tab, readings, repair, now }: Props) {
  const { exchange, currency, missing, currencyMissing } = tickerListing(readings), { statuses, unread } = tickerStatuses(readings, now)
  const place = exchange ? <span className={exchange.code ? styles.mono : undefined}>{exchange.text}</span> : missing === 'not_known' ? 'Exchange not known' : 'Exchange not recorded'
  const entry = onlyEntry(readings), selected = entry ? `&selected=${encodeURIComponent(entry.registry_key)}` : ''
  const pending = registryState(readings) === 'pending_validation', needs = isRepairable(symbol) ? repair : null
  return (
    <ObjectHeader
      name={tickerName(symbol, readings)} identifier={symbol} context={<>{place}, {currency ?? (currencyMissing === 'not_known' ? 'currency not known' : 'currency not recorded')}</>}
      statuses={statuses as [StatusView]}
      facts={unread.length || pending || needs ? <>
        {unread.map(text => <span key={text}>{text}</span>)}
        {needs ? <span className={styles.needs}>Dry run repair needs <span className={styles.mono}>{needs}</span></span> : null}
        {pending ? <TextLink href={`/universe/requests?q=${encodeURIComponent(symbol)}${selected}`}>Open request</TextLink> : null}
      </> : undefined}
      actions={<>
        {!isRepairable(symbol) ? null : repair === null ? <LinkButton href={repairHref(symbol)}>Dry run repair</LinkButton>
          : <Button disabled>Dry run repair</Button>}
        <LinkButton external href={siteTickerUrl(symbol)}>Open on site</LinkButton>
      </>}
      tabs={{ current: tab, items: TABS.map(({ id, label }) => ({ id, label, href: tabHref(symbol, id) })) }}
    />
  )
}
