import { ShellData } from '@/components/shell/ShellContext'
import MissingValue from '@/components/ui/MissingValue'
import PageSection from '@/components/ui/PageSection'
import PromptPanel from '@/components/ui/PromptPanel'
import ReadAgain from '@/components/ui/ReadAgain'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import Cuts, { cutPanels } from '@/components/data/Cuts'
import DataFrame from '@/components/data/DataFrame'
import DomainTable from '@/components/data/DomainTable'
import { TableFilterField } from '@/components/data/PagedTable'
import PriceDays from '@/components/data/PriceDays'
import PriceDuplicates from '@/components/data/PriceDuplicates'
import QualityPart from '@/components/data/QualityPart'
import Queues from '@/components/data/Queues'
import Sessions, { exchangeFilter, sessionPanels } from '@/components/data/Sessions'
import SettledTable from '@/components/data/SettledTable'
import styles from '@/components/data/Data.module.css'
import { requireAdminUser } from '@/lib/admin-auth'
import { parseCoverage } from '@/lib/answers/data-control-coverage'
import { DUPLICATES_QUERY, parseDomains, parseDuplicates } from '@/lib/data/domains'
import { needsAttention } from '@/lib/data/history-cut-view'
import { dayText } from '@/lib/data/names'
import { parseQuality } from '@/lib/data/quality'
import { everythingZero, scorecardWarning } from '@/lib/data/quality-view'
import { readState } from '@/lib/ops/read'
import { answerSource } from '@/lib/ops/sources'
import { environmentName } from '@/lib/ui/environment'
import { waitsOf } from '@/lib/ui/unread'

export default async function DomainsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdminUser()
  const asked = (await searchParams).duplicates === '1'
  const [quality, domains, coverage, duplicates] = await Promise.all([
    readState('data-control.quality', {}, parseQuality, admin),
    readState('data-control.domains', {}, parseDomains, admin),
    readState('data-control.coverage', { query: { limit: 1000 } }, parseCoverage, admin),
    asked ? readState('data-ops.duplicates', { query: DUPLICATES_QUERY }, parseDuplicates, admin) : null,
  ])
  const now = new Date().toISOString()
  const served = quality.state === 'ok' ? quality.data : null
  const sessions = served?.coverage.state === 'read' ? served.coverage.data : null
  const readAt = served ? <span>Read <Timestamp value={served.generatedAt} format="time" now={now} /></span> : null
  const scorecard = served && scorecardWarning(served.scorecard)
  const allZero = served && domains.state === 'ok' && everythingZero(served, domains.data)

  const cuts = served?.cuts.state === 'read' ? served.cuts : null
  // First while something waits for the owner, and among the quiet parts otherwise.
  const cutsFirst = cuts?.data.some(cut => needsAttention(cut, now))
  const cutSection = (
    <PageSection key="cuts" title="Cut histories" note={readAt}>
      {served?.cuts.state === 'not_served' ? <MissingValue reason="not_available" label="Not on this backend yet" /> : (
        <QualityPart name="Cut histories" reading={quality} section={({ cuts }) => cuts}>{data => <Cuts cuts={data} partial={cuts?.part !== null} now={now} />}</QualityPart>
      )}
    </PageSection>
  )

  return (
    <DataFrame panels={{
      ...(sessions ? sessionPanels({ coverage: sessions, settled: served?.settled.state === 'read' ? served.settled.data : null, now }) : {}),
      ...(cuts && served ? cutPanels(cuts.data, { environment: environmentName(), readAt: served.generatedAt, now }) : {}),
    }}>
      <ShellData sources={[answerSource('quality', 'Quality', quality), answerSource('domains', 'Domains', domains), answerSource('coverage', 'Coverage', coverage)]} />
      <WaitAndRead readings={[quality, domains, coverage]} />
      {allZero || scorecard ? (
        <div data-notices>
          {allZero ? <PromptPanel size="line" tone="warning" title="Every source returned zero." description="Check permissions." /> : null}
          {scorecard ? <PromptPanel size="line" tone="warning" {...scorecard} /> : null}
        </div>
      ) : null}
      <div className={styles.columns}>
        <div className={styles.aside}>
          <PageSection title="Queues" note={readAt}>
            {served ? <Queues quality={served} now={now} /> : quality.state === 'ok' ? null : <Unread name="Queues" reading={quality} />}
          </PageSection>
          <div className={styles.again}><ReadAgain waits={waitsOf([quality, domains, coverage, duplicates])} /></div>
        </div>
        <div className={styles.main}>
          {cutsFirst ? cutSection : null}
          <PageSection title="Rows per day" note={readAt}>
            <QualityPart name="Rows per day" reading={quality} section={({ prices }) => prices}>{days => <PriceDays days={days} now={now} />}</QualityPart>
          </PageSection>
          <PageSection title="Coverage by exchange and session" note={sessions ? <TableFilterField filter={exchangeFilter(sessions)} /> : readAt}>
            {sessions ? (
              <p className={styles.times}>
                <span>{sessions.build.endedAt ? <>Build ended <Timestamp value={sessions.build.endedAt} format="time" now={now} /></> : 'Build time not known'}</span>{readAt}
              </p>
            ) : null}
            <QualityPart name="Exchange coverage" reading={quality} section={({ coverage }) => coverage} buildDate={({ build }) => build.endedAt && dayText(now)(build.endedAt)}>
              {data => <Sessions coverage={data} now={now} />}
            </QualityPart>
          </PageSection>
          <PageSection title="Active tickers with a price" note={readAt}>
            <QualityPart name="Active tickers with a price" reading={quality} section={({ settled }) => settled}>{data => <SettledTable settled={data} now={now} />}</QualityPart>
          </PageSection>
          {cutsFirst ? null : cutSection}
          <PageSection title="Domains" note={domains.state === 'ok' ? <>Read <Timestamp value={now} format="time" now={now} /></> : null}>
            {domains.state === 'ok' ? <DomainTable rows={domains.data} coverage={coverage} now={now} /> : <Unread name="Domains" reading={domains} />}
          </PageSection>
          <PageSection title="Duplicates"><PriceDuplicates answer={duplicates} /></PageSection>
        </div>
      </div>
    </DataFrame>
  )
}
