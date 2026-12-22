import type { ReactNode } from 'react'
import ObjectPage from '@/components/ui/ObjectPage'
import PageSection from '@/components/ui/PageSection'
import Skeleton from '@/components/ui/Skeleton'
import Anchor from './Anchor'
import styles from './System.module.css'

// The sections of System. The address can name three of them: #recovery, #releases, #contract.
const TITLES = {
  host: 'Host', units: 'Failed units', alarms: 'Host alarms', recovery: 'Recovery', releases: 'Releases', components: 'Components',
  pools: 'Work pools', contract: 'Backend contract', configuration: 'Configuration', readings: 'Readings', capacity: 'Capacity', schemas: 'Schemas', files: 'Host files',
} as const
export type SystemPart = keyof typeof TITLES
export const titleOf = (part: SystemPart) => TITLES[part]

export function SystemSection({ part, note, children }: { part: SystemPart; note?: ReactNode; children: ReactNode }) {
  return <Anchor id={part} className={styles.section}><PageSection title={TITLES[part]} note={note}>{children}</PageSection></Anchor>
}

/** The breadcrumb is its h1, as on a list. */
export const SystemPage = ({ aside, children }: { aside: ReactNode; children: ReactNode }) => (
  <div className={styles.page}><ObjectPage header={null} aside={aside} asideLabel="Readings and server">{children}</ObjectPage></div>
)

export const SectionLoading = ({ part }: { part: SystemPart }) => (
  <SystemSection part={part}>
    <div className={styles.loading} aria-busy="true"><Skeleton width="long" /><Skeleton width="medium" /><Skeleton width="long" /></div>
  </SystemSection>
)

const MAIN: SystemPart[] = ['units', 'alarms', 'recovery', 'releases', 'components', 'pools', 'contract', 'configuration']
const ASIDE: SystemPart[] = ['readings', 'capacity', 'schemas']

export default function SystemLoading() {
  const sections = (parts: SystemPart[]) => parts.map(part => <SectionLoading key={part} part={part} />)
  return <SystemPage aside={sections(ASIDE)}>{sections(MAIN)}</SystemPage>
}
