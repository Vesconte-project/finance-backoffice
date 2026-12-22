import MissingValue from '@/components/ui/MissingValue'
import RowList from '@/components/ui/RowList'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import type { HostBackups, HostResult } from '@/lib/operations/operational-state'
import { writtenAt } from '@/lib/operations/written'
import { elapsedSeconds } from '@/lib/ui/format'
import styles from './Facts.module.css'

export function Backup({ result: { result, utc }, now }: { result: HostResult; now: string }) {
  if (result === 'ok') return <Timestamp value={utc} format="datetime" now={now} missing="not_recorded" />
  if (result === 'failed') return <><StatusBadge status="failed" />{utc ? <Timestamp value={utc} format="datetime" now={now} /> : null}</>
  return <MissingValue reason="not_known" />
}

export function Restore({ backups: { restore: { result, utc }, restoreMatchesBackup: matches }, now }: { backups: HostBackups; now: string }) {
  if (result === 'failed') return <StatusBadge status="failed" label={`Restore failed${utc ? ` ${writtenAt(now).day(utc)}` : ''}`} />
  if (result !== 'ok') return <MissingValue reason="not_known" />
  if (matches === false) return <StatusBadge status="unknown" label="Not from a recorded backup" />
  const seconds = elapsedSeconds(utc, now), days = seconds === null ? null : Math.floor(seconds / 86_400)
  const day = <span><Timestamp value={utc} format="day" now={now} missing="not_recorded" />{days === null ? null : `, ${days === 0 ? 'today' : `${days} d ago`}`}</span>
  return matches === null ? <span className={styles.stack}>{day}<MissingValue reason="not_known" label="Backup not known" /></span> : day
}

/** The last backup and the last restore that was proven. */
export default function Recovery({ backups, now }: { backups: HostBackups; now: string }) {
  return (
    <RowList items={[
      { label: 'Last backup', value: <Backup result={backups.backup} now={now} />, mono: backups.backup.result === 'ok' },
      { label: 'Restore proven', value: <Restore backups={backups} now={now} />, mono: backups.restore.result === 'ok' && backups.restoreMatchesBackup === true },
    ]} />
  )
}
