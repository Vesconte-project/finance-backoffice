import { code, flag, instant, list, MalformedAnswer, nullable, oneOf, row, type Reader } from '../answers/shape'

// GET /v1/admin/operational-state, which has no schema in the contract. Only the sections
// that a page shows are read here.

const EMITTER = 'finance-production'

export type HostSection<T> = { code: string; observedAt: string; data: T } | { code: string; observedAt: string | null; data: null }
export type HostResult = { result: 'ok' | 'failed' | null; utc: string | null }
export type HostBackups = { backup: HostResult; restore: HostResult; restoreMatchesBackup: boolean | null }
export type MonitorItem = { kind: string; code: string; pending: boolean }

export type HostState = {
  generatedAt: string
  // False: it missed three readings, so nothing in it is current.
  fresh: boolean
  backups: HostSection<HostBackups>
  failedUnits: HostSection<{ count: number }>
  monitor: HostSection<MonitorItem[]>
}

// Null: the server sent nothing since the backend started, or for 24 hours.
export function parseHostState(payload: unknown): HostState | null {
  const emitters = list(row)(row(payload).emitters)
  const own = emitters.find(({ emitter }) => emitter === EMITTER)
  if (!own) return null
  const sections = row(own.sections)
  return {
    generatedAt: instant(own.generated_at), fresh: flag(own.fresh),
    backups: section(readBackups)(sections.backups),
    failedUnits: section(data => ({ count: list(row)(row(data).items).length }))(sections.failed_units),
    monitor: section(data => list(readAlarm)(row(data).items))(sections.monitor),
  }
}

const section = <T>(read: Reader<T>): Reader<HostSection<T>> => value => {
  const served = row(value)
  if (oneOf('observed', 'unavailable')(served.status) === 'unavailable') return { code: code(served.code), observedAt: nullable(instant)(served.observed_at), data: null }
  if (served.data === null) throw new MalformedAnswer('An observed section has no data.')
  return { code: code(served.code), observedAt: instant(served.observed_at), data: read(served.data) }
}

const readResult: Reader<HostResult> = value => {
  const { result, utc } = row(value)
  return { result: nullable(oneOf('ok', 'failed'))(result), utc: nullable(instant)(utc) }
}
const readBackups: Reader<HostBackups> = value => {
  const data = row(value)
  return { backup: readResult(data.backup), restore: readResult(data.restore), restoreMatchesBackup: nullable(flag)(data.restore_matches_backup) }
}
const readAlarm: Reader<MonitorItem> = value => {
  const item = row(value)
  return { kind: code(item.kind), code: code(item.code), pending: flag(item.pending) }
}
