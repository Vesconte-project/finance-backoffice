import { Suspense, type ReactNode } from 'react'
import FactList, { type Fact } from '@/components/ui/FactList'
import { readState, type ReadState } from '@/lib/ops/read'
import { readRegistry, registryTexts } from '@/lib/universe/registry'
import { parseTickerEntity } from '@/lib/universe/ticker-answers'
import ReadWhenOpen from './ReadWhenOpen'
import styles from './Universe.module.css'

type Props = { symbol: string; readiness: string | null; /** The row of the address. Only that one is read. */ open: boolean }

/** The registry and the entity of the open ticker. Read when it opens, never for the whole list. */
export default function TickerIdentity({ symbol, readiness, open }: Props) {
  const quiet = <span className={styles.quiet}>Reading</span>
  const waiting = <FactList items={[{ label: 'Registry', value: quiet }, { label: 'Entity id', value: quiet }, { label: 'Readiness', value: readiness }]} />
  return open ? <Suspense fallback={waiting}><Identity symbol={symbol} readiness={readiness} /></Suspense> : <>{waiting}<ReadWhenOpen symbol={symbol} /></>
}

export const shortEntity = (id: string): string => id.length > 13 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id

/** What to say in the place of the value. Null shows as not known. */
export function missing(reading: ReadState<unknown>): ReactNode {
  if (reading.state === 'no_permission') return <>Needs <span className={styles.mono}>{reading.permissions.join(', ')}</span></>
  return reading.state === 'not_served' ? 'Not on this backend yet' : null
}

async function Identity({ symbol, readiness }: Omit<Props, 'open'>) {
  const [registry, entity] = await Promise.all([readRegistry(symbol), readState('entities.resolve', { query: { symbol } }, parseTickerEntity)])
  const texts = registry.state === 'ok' ? registryTexts(registry.data) : null
  const id = entity.state === 'ok' ? entity.data?.id ?? null : null
  const facts: Fact[] = [
    { label: 'Registry', value: registry.state !== 'ok' ? missing(registry) : texts === null ? null
      : texts.length ? texts.map((text, at) => <span key={at} className={styles.entry}>{text}</span>) : 'Not registered' },
    { label: 'Entity id', value: entity.state !== 'ok' ? missing(entity) : id && shortEntity(id), missing: entity.state === 'ok' ? 'not_recorded' : 'not_known', copy: id, mono: id !== null },
    { label: 'Readiness', value: readiness },
  ]
  return <FactList items={facts} />
}
