import { ShellData } from '@/components/shell/ShellContext'
import { HomeSection } from '@/components/ui/HomePage'
import PromptPanel from '@/components/ui/PromptPanel'
import RowList from '@/components/ui/RowList'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import { readAccessRoles, readCoverage, readQuality, readSuspended } from '@/lib/home/readings'
import { everythingIsZero, waitingRows, type WaitingRow } from '@/lib/home/waiting'
import { JOBS_QUERY, navigationCounts } from '@/lib/ops/counters'
import { readPendingRequests, readRecentJobs } from '@/lib/ops/shell-readings'
import { daysBetween } from '@/lib/operations/written'
import { answerSource } from '@/lib/ops/sources'
import { elapsedSeconds, formatDuration } from '@/lib/ui/format'
import { sectionOf } from './HomeLoading'
import styles from './Home.module.css'

function valueOf(value: WaitingRow['value'], now: string) {
  if (!value) return null
  if ('count' in value) return `${value.count}${value.more ? '+' : ''}`
  const left = elapsedSeconds(now, value.until)
  return <span><Timestamp value={value.until} format="day" now={now} />{left === null ? null : `, ${left < 86_400 ? formatDuration(left < 3600 ? left : left - left % 3600) : `${daysBetween(now, value.until)} d`}`}</span>
}

export default async function Waiting({ userId, now }: { userId: string; now: string }) {
  const [jobs, pending, suspended, coverage, roles, quality] = await Promise.all([readRecentJobs(), readPendingRequests(), readSuspended(), readCoverage(), readAccessRoles(), readQuality()])
  const readings = { jobs, pending, suspended, coverage, roles, quality }, clock = new Date(now)
  const rows = waitingRows(readings, userId, clock)
  // The section of the coverage says why that one was not read.
  const failures = [['Repair jobs', jobs], ['Ticker requests', pending], ['Suspensions', suspended], ['Your access', roles], ['Cut histories', quality]] as const
  return (
    <HomeSection {...sectionOf('waiting')}>
      <ShellData counts={navigationCounts({ pending, jobs: { reading: jobs, now: clock, limit: JOBS_QUERY.limit } })} sources={[answerSource('requests', 'Requests', pending), answerSource('jobs', 'Jobs', jobs)]} />
      {everythingIsZero(readings) ? <div data-notices><PromptPanel size="line" tone="warning" title="Every source returned zero." description="Check permissions." /></div>
        : rows.length ? null : <p className={styles.fact}>Nothing waiting</p>}
      {rows.length ? <RowList items={rows.map(({ label, href, value }) => ({ label, href, value: valueOf(value, now), mono: value !== null }))} /> : null}
      {failures.map(([name, reading]) => reading.state === 'ok' || (name === 'Cut histories' && reading.state === 'not_served') ? null : <div data-notices key={name}><Unread form="line" name={name} reading={reading} /></div>)}
    </HomeSection>
  )
}
