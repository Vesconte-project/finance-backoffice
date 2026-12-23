import { ShellData } from '@/components/shell/ShellContext'
import FactList from '@/components/ui/FactList'
import { TextLink } from '@/components/ui/LinkButton'
import MissingValue, { NotRead } from '@/components/ui/MissingValue'
import ObjectPage from '@/components/ui/ObjectPage'
import PageSection from '@/components/ui/PageSection'
import ReadAgain from '@/components/ui/ReadAgain'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import AtlasCoverage from '@/components/data/AtlasCoverage'
import styles from '@/components/data/Data.module.css'
import { requireAdminUser } from '@/lib/admin-auth'
import { parseWeeklyCoverage, parseWeeklyHealth, type WeeklyHealth } from '@/lib/atlas-weekly-admin'
import { dayText } from '@/lib/data/names'
import { atlasState } from '@/lib/ops/atlas'
import { readState, type ReadState } from '@/lib/ops/read'
import { answerSource } from '@/lib/ops/sources'
import { waitsOf } from '@/lib/ui/unread'

export default async function AtlasPage() {
  const admin = await requireAdminUser()
  const [health, coverage] = await Promise.all([
    readState('relationship-map.source-health', {}, parseWeeklyHealth, admin),
    readState('relationship-map.coverage', {}, parseWeeklyCoverage, admin),
  ])
  const now = new Date().toISOString()
  const readAt = (reading: ReadState<{ generatedAt: string }>) => reading.state === 'ok' ? <Timestamp value={reading.data.generatedAt} format="time" now={now} /> : <NotRead state={reading.state} />

  return (
    <ObjectPage header={null} asideLabel="Readings" aside={
      <PageSection title="Readings">
        <FactList items={[{ label: 'Map health', value: readAt(health) }, { label: 'Map coverage', value: readAt(coverage) }]} />
        <p className={styles.note}>This page does not know if the weekly job ran.</p>
        <p className={styles.note}><TextLink href="/operations/runs">See runs</TextLink></p>
        <div className={styles.check}><ReadAgain waits={waitsOf([health, coverage])} /></div>
      </PageSection>
    }>
      <ShellData sources={[answerSource('atlas-health', 'Map health', health), answerSource('atlas-coverage', 'Map coverage', coverage)]} />
      <WaitAndRead readings={[health, coverage]} />
      <PageSection title="Health">
        {health.state === 'ok' ? <Health health={health.data} now={now} /> : <Unread name="Map health" reading={health} />}
      </PageSection>
      <AtlasCoverage coverage={coverage} now={now} />
    </ObjectPage>
  )
}

function Health({ health, now }: { health: WeeklyHealth; now: string }) {
  const { view, week, sentence } = atlasState(health, dayText(now))
  const { expectedWeekStart, expectedAsOf, latestAsOf, companyCount, zoneCount } = health
  const day = (value: string | null) => value && <Timestamp value={value} format="day" now={now} />
  // Without a map the backend sends 0.
  const none = <MissingValue reason="not_available" label="None published" />
  return (
    <>
      <FactList items={[
        { label: 'State', value: view ? <StatusBadge {...view} /> : week },
        { label: 'Expected week', value: <span>Starts {day(expectedWeekStart)}</span> },
        { label: 'Expected date', value: day(expectedAsOf) },
        { label: 'Newest map', value: day(latestAsOf) ?? none },
        { label: 'Companies', value: latestAsOf ? companyCount : none, mono: true },
        { label: 'Zones', value: latestAsOf ? zoneCount : none, mono: true },
      ]} />
      {sentence ? <p className={styles.result}>{sentence}</p> : null}
    </>
  )
}
