import Kbd from '@/components/ui/Kbd'
import StatusMark from '@/components/ui/StatusMark'
import Timestamp from '@/components/ui/Timestamp'
import type { Clock } from '@/lib/ui/format'
import styles from './StatusBar.module.css'

/** `unavailable` can still have the time of an older reading. */
export type SourceReading = {
  id: string
  label: string
  state: 'read' | 'unavailable'
  readAt: string | null
}

type StatusBarProps = {
  sources: readonly SourceReading[]
  shortcuts: readonly { keys: readonly string[]; label: string }[]
  now: Clock
}

const KEY_NAMES: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc' }

export default function StatusBar({ sources, shortcuts, now }: StatusBarProps) {
  // Anything but `read` did not answer. Those come first: the end of the line can be cut.
  const missing = sources.filter(source => source.state !== 'read')
  const read = sources.filter(source => source.state === 'read')
  return (
    <footer className={styles.bar}>
      {missing.map(source => (
        <span key={source.id} className={styles.missing}>
          <StatusMark mark="unknown" size={12} />{source.label} did not answer
          {source.readAt === null ? null : <span className={styles.reading}>last read <Timestamp value={source.readAt} format="time" now={now} /></span>}
        </span>
      ))}
      {read.map(source => (
        <span key={source.id} className={styles.reading}>{source.label} <Timestamp value={source.readAt} format="time" now={now} /></span>
      ))}
      {sources.length > 0 ? <span className={styles.zone}>Times in UTC</span> : null}
      <span className={styles.shortcuts}>
        {shortcuts.map(({ keys, label }) => (
          <span key={`${keys.join(' ')} ${label}`} className={styles.shortcut}>{keys.map(key => <Kbd key={key}>{KEY_NAMES[key] ?? key}</Kbd>)}{label}</span>
        ))}
      </span>
    </footer>
  )
}
