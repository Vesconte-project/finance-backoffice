'use client'

import FactList, { type Fact } from '@/components/ui/FactList'
import { TextLink } from '@/components/ui/LinkButton'
import { QuietFact } from '@/components/ui/MissingValue'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import Timestamp from '@/components/ui/Timestamp'
import { changeText, cutLines, cutState, cutView, partName, PROOF, refusalText, REPAIR_TEXT, restoreErrorText, sourceName } from '@/lib/data/history-cut-view'
import type { HistoryCut, RestorationPlan } from '@/lib/data/history-cuts'
import { rangeText, yearDayText } from '@/lib/data/names'
import { shortId } from '@/lib/ui/palette'
import CutActions from './CutActions'
import styles from './Data.module.css'

const number = (value: number | null) => value?.toLocaleString('en-US') ?? null

type CutPanelProps = { cut: HistoryCut; environment: string | null; readAt: string; now: string }

export default function CutPanel({ cut, environment, readAt, now }: CutPanelProps) {
  const { symbol, floor, asked, plan, decision, restored, repair, malformed } = cut
  const view = cutView(cut), state = cutState(cut)
  const time = (value: string | null) => value === null ? null : <Timestamp value={value} format="datetime" now={now} />
  const other = malformed.filter(part => state !== 'unreadable' || !['plan', 'decision', 'restored'].includes(part))
  return (
    <SidePanel
      title={`Cut history of ${symbol}`} {...('word' in view ? { meta: view.word } : { status: view })}
      next={{ text: cutLines(cut).join(' '), action: <CutActions cut={cut} environment={environment} readAt={readAt} now={now} /> }}
    >
      {other.map(part => <p key={part} className={styles.listNote}>{partName(part)} can’t be read.</p>)}
      {plan?.state === 'refused' ? <PanelSection title="Why it was refused"><Reasons codes={plan.reasons} /></PanelSection> : null}
      {restored ? (
        <PanelSection title="Restored">
          <FactList items={[
            { label: 'Prices', value: rangeText(restored.period.from, restored.period.to), mono: true }, { label: 'Rows', value: number(restored.rows), mono: true }, { label: 'Restored', value: time(restored.at) },
            { label: 'Indicators', value: repair === 'unknown' ? null : repair === 'done' ? 'Done' : 'Pending' },
          ]} />
          <p className={styles.note}>{REPAIR_TEXT[repair]}</p>
        </PanelSection>
      ) : null}
      {decision ? (
        <PanelSection title="Last decision">
          <FactList items={[
            { label: 'Decision', value: decision.decision === 'approve' ? 'Approved' : 'Rejected' }, { label: 'Decided', value: time(decision.at) }, { label: 'Attempt', value: decision.attempt, mono: true },
            ...(decision.error === null || decision.status === 'failed' ? [] : [{ label: 'Worker', value: restoreErrorText(decision.error) ?? decision.error }]),
            { label: 'Job', value: <TextLink kind="object" href={`/data/jobs/${encodeURIComponent(decision.jobId)}`}>{shortId(decision.jobId)}</TextLink>, copy: decision.jobId, mono: true },
          ]} />
        </PanelSection>
      ) : null}
      {plan ? <PanelSection title="Plan"><Plan plan={plan} now={now} /></PanelSection> : null}
      <PanelSection title="What was removed">
        <FactList items={[
          { label: 'Ticker', value: <TextLink kind="object" href={`/tickers/${encodeURIComponent(symbol)}`}>{symbol}</TextLink>, mono: true },
          ...(floor || !restored ? [
            { label: 'Dates', value: floor && rangeText(floor.removed.from, floor.removed.to), mono: true }, { label: 'Rows', value: floor && number(floor.rows), mono: true },
            { label: 'Starts now at', value: floor && yearDayText(floor.firstKept), mono: true },
          ] : []),
          { label: 'Last asked', value: asked && time(asked.at), missing: 'not_recorded' },
          ...(asked ? [{ label: 'Days asked', value: rangeText(asked.kept.from, asked.kept.to), mono: true }] : []),
        ]} />
        {asked ? <p className={styles.note}>The source was last asked for these days then, and they were kept out. It does not say that rows exist.</p> : null}
      </PanelSection>
    </SidePanel>
  )
}

const Reasons = ({ codes }: { codes: readonly string[] }) => (
  <ul className={styles.reasons}>{codes.map(code => { const words = refusalText(code); return <li key={code}>{words ?? <span className={styles.mono}>{code}</span>}</li> })}</ul>
)

/** A refused plan leaves out what the check did not reach. */
function Plan({ plan, now }: { plan: RestorationPlan; now: string }) {
  const { source, checkedAt, period, sessions, rows, excludedDays, largestMove, overlap, junction, dividends, splits } = plan.checks
  const facts: Fact[] = [
    { label: 'Source', value: source && sourceName(source) },
    { label: 'Period', value: period && rangeText(period.from, period.to), mono: true },
    { label: 'Sessions', value: number(sessions), mono: true },
    { label: 'Rows to write', value: plan.state === 'ready' ? number(rows) : null, mono: true },
    { label: 'Excluded days', value: excludedDays === null ? null : <>{number(excludedDays)} without a session</>, mono: true },
    { label: 'Largest move', value: largestMove && `${changeText(largestMove.change)} on ${yearDayText(largestMove.date)}`, mono: true },
    { label: 'Difference', value: overlap && `${changeText(overlap.difference, false)} at most in ${number(overlap.sessions)} sessions`, mono: true },
    { label: 'Where they meet', value: junction && <span className={styles.lines}><span>{changeText(junction.open)}, close to open</span><span>{changeText(junction.adjustment)}, adjustment</span></span>, mono: true },
    { label: 'Dividends', value: dividends === 0 ? <QuietFact fact="None" /> : dividends, mono: true },
    { label: 'Splits', value: splits === 0 ? <QuietFact fact="None" /> : splits, mono: true },
    { label: 'Checked', value: checkedAt && <Timestamp value={checkedAt} format="datetime" now={now} /> },
    ...(plan.state === 'ready' ? [{ label: 'Digest', value: plan.digest, copy: plan.digest, mono: true }] : []),
  ]
  return (
    <>
      <FactList items={plan.state === 'ready' ? facts : facts.filter(({ value }) => value !== null)} />
      {plan.state === 'ready' ? <p className={styles.note}>{PROOF}</p> : null}
    </>
  )
}
