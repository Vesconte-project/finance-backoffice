import PromptPanel from '@/components/ui/PromptPanel'
import { isPartial } from '@/lib/operations/host'
import type { HostSection, HostState } from '@/lib/operations/operational-state'
import { writtenAt } from '@/lib/operations/written'
import styles from './Panel.module.css'

// What Home and System say when the state of the server is missing, old or not whole.

export const NoHostState = () => (
  <div data-notices><PromptPanel size="line" tone="warning" title="No host state received." description="Nothing arrived since the backend started, or for 24 hours." /></div>
)

export function OldHostState({ host: { fresh, generatedAt }, now }: { host: Pick<HostState, 'fresh' | 'generatedAt'>; now: string }) {
  return fresh ? null : <div data-notices><PromptPanel size="line" tone="warning" title={`Host last read at ${writtenAt(now).time(generatedAt)}.`} description="It may have changed." /></div>
}

/** Why one section has nothing to show, or only part of it. */
export function SectionLines({ name, section }: { name: string; section: HostSection<unknown> }) {
  const code = <span className={styles.mono}>{section.code}</span>
  if (section.data === null) return <div data-notices><PromptPanel size="line" tone="error" title={`${name} could not be read`} description={code} /></div>
  return isPartial(section) ? <div data-notices><PromptPanel size="line" tone="warning" title="Only part was read" description={code} /></div> : null
}
