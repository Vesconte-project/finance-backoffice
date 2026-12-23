import Kbd from '@/components/ui/Kbd'
import StatusMark from '@/components/ui/StatusMark'
import Timestamp from '@/components/ui/Timestamp'
import type { Clock } from '@/lib/ui/format'
import styles from './StatusBar.module.css'

export type SourceReading = {
  id: string
  label: string
  /**
   * `answered`: read, and the answer has no time of its own, so nothing is drawn. `reading`: on
   * its way. `unavailable` can still have the time of an older reading.
   */
  state: 'read' | 'partial' | 'answered' | 'reading' | 'unavailable' | 'not_served' | 'no_permission'
  readAt: string | null
  /** The answer that brought it, when one brings several. A page with that answer replaces them all. */
  answer?: string
  /** The code of the failure, shown on hover. */
  code?: string | null
}

type StatusBarProps = {
  sources: readonly SourceReading[]
  shortcuts: readonly { keys: readonly string[]; label: string }[]
  now: Clock
}

const MISSING: Partial<Record<string, string>> = { partial: ' partly read', not_served: ' not on this backend yet', no_permission: ': no permission' }

const KEY_NAMES: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc' }

export default function StatusBar({ sources, shortcuts, now }: StatusBarProps) {
  // A state outside the list counts as not read. Those come first, and with many of them the bar has
  // two lines. With many sources of any kind it has them only where the window is not wide.
  const missing = sources.filter(source => !['read', 'answered', 'reading'].includes(source.state))
  const read = sources.filter(source => source.state === 'read')
  const reading = sources.filter(source => source.state === 'reading')
  return (
    <footer className={styles.bar} data-many={missing.length > 3 || undefined} data-long={missing.length + read.length > 4 || undefined}>
      {missing.map(source => (
        <span key={source.id} className={styles.missing} title={source.code ?? undefined}>
          <StatusMark mark="unknown" size={12} />{source.label}{MISSING[source.state] ?? ' not read'}
          {source.readAt === null ? null : <span className={styles.reading}>{source.state === 'partial' ? null : 'last read '}<Timestamp value={source.readAt} format="time" now={now} /></span>}
        </span>
      ))}
      {read.map(source => (
        <span key={source.id} className={styles.reading}>{source.label} <Timestamp value={source.readAt} format="time" now={now} /></span>
      ))}
      {reading.length > 0 ? <span className={styles.reading}>Reading {reading.map(source => source.label).join(', ')}</span> : null}
      {missing.length + read.length > 0 ? <span className={styles.zone}>Times in UTC</span> : null}
      <span className={styles.shortcuts}>
        {shortcuts.map(({ keys, label }) => (
          <span key={`${keys.join(' ')} ${label}`} className={styles.shortcut}>{keys.map(key => <Kbd key={key}>{KEY_NAMES[key] ?? key}</Kbd>)}{label}</span>
        ))}
      </span>
    </footer>
  )
}
