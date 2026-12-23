import { HomeSection } from '@/components/ui/HomePage'
import { TextLink } from '@/components/ui/LinkButton'
import MissingValue from '@/components/ui/MissingValue'
import NightTimeline, { NightKey } from '@/components/ui/NightTimeline'
import RowList from '@/components/ui/RowList'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import VisuallyHidden from '@/components/ui/VisuallyHidden'
import { newestSession, type PipelineRow } from '@/lib/answers/ops-pipelines'
import { laterToday } from '@/lib/home/later'
import { earlierText, nightRows, nightWindow } from '@/lib/home/night'
import { classify, readReason, statusOf } from '@/lib/ops/health'
import { readPipelines } from '@/lib/ops/shell-readings'
import { sectionOf } from './HomeLoading'
import styles from './Home.module.css'

// The three sections of Home that come from the pipelines. The title already offers to read
// them again.

export async function LastNight({ now }: { now: string }) {
  const pipelines = await readPipelines(), clock = new Date(now)
  if (pipelines.state !== 'ok') return <HomeSection {...sectionOf('night')}><div data-notices><Unread form="line" again={false} name="Pipelines" reading={pipelines} /></div></HomeSection>
  const { rows, earlier, summary } = nightRows(pipelines.data.pipelines, clock)
  const note = earlier.length > 3 ? <TextLink kind="object" href="/operations">{`${earlier.length} pipelines ran earlier.`}</TextLink> : earlierText(earlier, clock)
  return (
    <HomeSection {...sectionOf('night')} note={<NightKey />}>
      <p className={styles.subtitle}>Last run of each pipeline<VisuallyHidden>. {summary}</VisuallyHidden></p>
      <NightTimeline rows={rows} {...nightWindow(clock)} now={now} note={note} />
    </HomeSection>
  )
}

const MARKETS = [['Asia', 'market-daily.apac'], ['Europe', 'market-daily.eu'], ['US', 'market-daily.us']] as const

function PricesRan({ row }: { row: PipelineRow | undefined }) {
  if (!row) return <StatusBadge status="unknown" />
  return readReason(row) === 'run_returned_rows' && classify(row).group === 'ran' ? <span className={styles.muted}>Prices ran</span> : <StatusBadge {...statusOf(row)} />
}

export async function Markets({ now }: { now: string }) {
  const pipelines = await readPipelines()
  if (pipelines.state !== 'ok') return <HomeSection {...sectionOf('markets')}><div data-notices><Unread form="line" again={false} name="Pipelines" reading={pipelines} /></div></HomeSection>
  const { pipelines: rows, settled_sessions: sessions } = pipelines.data
  return (
    <HomeSection {...sectionOf('markets')} note="Closed session">
      <RowList items={MARKETS.map(([label, key]) => ({
        label,
        value: <><PricesRan row={rows.find(row => row.key === key)} /><Timestamp value={newestSession(sessions ?? [], key)?.session} format="day" now={now} /></>,
      }))} />
    </HomeSection>
  )
}

export async function LaterToday({ now }: { now: string }) {
  const pipelines = await readPipelines()
  if (pipelines.state !== 'ok') return <HomeSection {...sectionOf('later')}><div data-notices><Unread form="line" again={false} name="Pipelines" reading={pipelines} /></div></HomeSection>
  const rows = laterToday(pipelines.data.pipelines, new Date(now))
  return (
    <HomeSection {...sectionOf('later')} note="UTC">
      {rows.length ? <RowList items={rows.map(({ key, name, times, note }) => ({
        key, label: name,
        value: <>{note ? <span className={styles.muted}>{note}</span> : null}{times ? <span className={styles.mono}>{times.join(', ')}</span> : <MissingValue reason="not_known" />}</>,
      }))} /> : <p className={styles.fact}>Nothing else today</p>}
    </HomeSection>
  )
}
