import type { ReactNode } from 'react'
import FactList, { type Fact } from '@/components/ui/FactList'
import PageSection from '@/components/ui/PageSection'
import NameText from '@/components/universe/NameText'
import { shortEntity } from '@/components/universe/TickerIdentity'
import { NotRead } from '@/components/ui/MissingValue'
import { UnreadText } from '@/components/ui/UnreadPanel'
import { readinessName, registryName } from '@/lib/ops/names'
import { registryTexts } from '@/lib/universe/registry'
import { registryStates, tickerListing, type TickerReadings } from '@/lib/universe/ticker'
import styles from './Tickers.module.css'

const countries = new Intl.DisplayNames('en', { type: 'region' })
/** Only a code of two letters has a name. Any other value shows as it is. */
const countryText = (country: string | null) => country && /^[A-Z]{2}$/.test(country) ? countries.of(country) ?? country : country

export default function IdentityPart({ readings }: { readings: TickerReadings }) {
  const { entity: reading, tracked } = readings, listing = tickerListing(readings)
  const entity = reading.state === 'ok' ? reading.data : null
  // Read and without a value is not the same as not read.
  const fact = (label: string, value: string | null | undefined, rest: Partial<Fact> = {}): Fact => ({
    label, value: reading.state === 'ok' ? value ?? null : <NotRead {...reading} />, missing: reading.state === 'ok' ? 'not_recorded' : 'not_known', ...(value ? rest : {}) })
  const row = tracked.state === 'ok' ? tracked.data.row : null
  return (
    <PageSection title="Identity">
      <FactList items={[
        fact('Legal name', entity?.legalName), fact('Country', countryText(entity?.country ?? null)),
        { label: 'Exchange', value: listing.exchange && <NameText name={listing.exchange} />, missing: listing.missing },
        fact('LEI', entity?.lei, { mono: true, copy: entity?.lei }),
        { ...fact('Matched by', entity?.method), ...(entity?.method ? { value: <><span className={styles.mono}>{entity.method}</span>{entity.confidence === null ? null : `, ${entity.confidence.toFixed(2)}`}</> } : {}) },
        { label: 'Readiness', value: readinessName(row?.readinessState ?? null) },
        { label: 'Registry', value: registryValue(readings) },
        fact('Entity id', entity?.id && shortEntity(entity.id), { mono: true, copy: entity?.id }),
      ]} />
    </PageSection>
  )
}

/** When the two answers disagree, both are said, and also when one of them was not read. */
function registryValue(readings: TickerReadings) {
  const { summary, registry } = registryStates(readings), reading = readings.registry
  const said = registryName(summary)
  const texts = reading.state === 'ok' ? registryTexts(reading.data) ?? [] : []
  const entries = texts.length ? texts : registry ? [registryName(registry) ?? 'Not known'] : []
  if (said && reading.state !== 'ok') return lines([said, <UnreadText key="registry" name="Registry" reading={reading} />])
  if (said && summary === registry) return entries.length > 1 ? lines(entries) : said
  if (said && registry) return lines([`${said} in the summary`, `${entries[0]} in the registry`])
  if (said) return lines(entries.length ? [`${said} in the summary`, ...entries] : [said])
  return entries.length ? lines(entries) : reading.state === 'ok' ? null : <NotRead {...reading} />
}
const lines = (texts: readonly ReactNode[]) => texts.map((text, at) => <span key={at} className={styles.entry}>{text}</span>)
