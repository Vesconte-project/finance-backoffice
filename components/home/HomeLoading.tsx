import HomePage, { HomeSection } from '@/components/ui/HomePage'
import Skeleton from '@/components/ui/Skeleton'
import styles from './Home.module.css'

// The sections of Home, with their place on the phone and the rows to expect.
const SECTIONS = {
  waiting: { title: 'Waiting on an admin', phone: 1, rows: 4 },
  outside: { title: 'Outside the pipelines', phone: 2, rows: 3 },
  night: { title: 'Last night', phone: 3, rows: 13 },
  coverage: { title: 'Coverage', phone: 4, rows: 3 },
  markets: { title: 'Markets', phone: 5, rows: 3 },
  recovery: { title: 'Recovery', phone: 6, rows: 2 },
  later: { title: 'Later today', phone: 7, rows: 6 },
} as const
export type HomeSectionName = keyof typeof SECTIONS

export const sectionOf = (name: HomeSectionName) => ({ title: SECTIONS[name].title, phone: SECTIONS[name].phone })

const Rows = ({ count, className }: { count: number; className?: string }) => (
  <ul className={`${styles.loading} ${className ?? ''}`} aria-busy="true" aria-label="Reading">
    {Array.from({ length: count }, (_, index) => <li key={index}><Skeleton width="medium" /><Skeleton width="short" /></li>)}
  </ul>
)

export const SectionLoading = ({ name }: { name: HomeSectionName }) => <HomeSection {...sectionOf(name)}><Rows count={SECTIONS[name].rows} /></HomeSection>

const section = (name: HomeSectionName) => <SectionLoading key={name} name={name} />
const EMPTY = [section('night'), [section('coverage'), section('markets'), section('recovery'), section('outside')], [section('waiting'), section('later')]] as const

/** Home before its pipelines are read. `columns`: the ones that no longer wait. */
export default function HomeLoading({ columns = EMPTY }: { columns?: Parameters<typeof HomePage>[0]['columns'] }) {
  return <HomePage title="Reading pipelines" problems={<Rows count={4} className={styles.problems} />} columns={columns} />
}
