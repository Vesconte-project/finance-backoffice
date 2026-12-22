import FactList from '@/components/ui/FactList'
import LinkButton from '@/components/ui/LinkButton'
import MissingValue from '@/components/ui/MissingValue'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import Timestamp from '@/components/ui/Timestamp'
import type { RunRow } from '@/lib/operations/runs'
import { RunTime } from './cells'
import styles from './Panel.module.css'

const Code = ({ children }: { children: string }) => <span className={styles.mono}>{children}</span>

/** What Prefect says of one run. Its messages stay in the server. */
export default function RunPanel({ run, now }: { run: RunRow; now: string }) {
  const { flowName, state, refusal, errorType, url } = run, late = run.group === 'late'
  const time = (value: string | null) => <Timestamp value={value} format="datetime" now={now} missing="not_recorded" />
  const open = url ? <LinkButton variant="primary" href={url} external>Open in Prefect</LinkButton> : undefined
  const text = state.filter === 'completed' ? 'Completed means the run ended. It does not prove new data.' : open ? 'The logs of this run are in Prefect.' : null
  return (
    <SidePanel title={flowName ?? 'Flow not recorded'} status={state.status} next={text ? { text, action: open } : undefined}>
      {refusal ? (
        <PanelSection title="Code">
          <FactList items={[{ label: 'Refusal', value: refusal.code ? <Code>{refusal.code}</Code> : refusal.text }]} />
          {refusal.code && refusal.text ? <p className={styles.note}>{refusal.text}</p> : null}
        </PanelSection>
      ) : null}
      <PanelSection title="Run">
        <FactList items={[
          ...(late ? [{ label: 'Due', value: time(run.expectedAt) }] : []),
          { label: 'Started', value: late ? <MissingValue reason="not_recorded" /> : time(run.startedAt) },
          ...(late ? [] : [{ label: 'Ended', value: time(run.endedAt) }, { label: 'Duration', value: <RunTime run={run} now={now} />, mono: true }, { label: 'Prefect state', value: run.stateName && <Code>{run.stateName}</Code> }]),
          // The served word when it has no translation here.
          ...(state.raw ? [{ label: 'State code', value: <Code>{state.raw}</Code> }] : []),
          ...(errorType ? [{ label: 'Error type', value: <Code>{errorType}</Code> }] : []),
          { label: 'Name', value: <Code>{run.name}</Code> },
          { label: 'Run id', value: run.id, mono: true, copy: run.id },
        ]} />
      </PanelSection>
    </SidePanel>
  )
}
