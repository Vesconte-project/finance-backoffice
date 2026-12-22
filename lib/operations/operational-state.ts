import { code, count, flag, instant, list, MalformedAnswer, nullable, oneOf, row, text, type Reader } from '../answers/shape'

// GET /v1/admin/operational-state, which has no schema in the contract. Only the sections
// that a page shows are read here.

const EMITTER = 'finance-production'

export type HostSection<T> = { code: string; observedAt: string; data: T } | { code: string; observedAt: string | null; data: null }
export type HostResult = { result: 'ok' | 'failed' | null; utc: string | null }
export type HostBackups = { backup: HostResult; restore: HostResult; restoreMatchesBackup: boolean | null; maintenance: HostResult; withinLimit: boolean | null }
export type MonitorItem = { kind: string; code: string; at: string; pending: boolean }
export type FailedUnit = { unit: string; since: string | null }

export type HostState = {
  generatedAt: string
  // False: it missed three readings, so nothing in it is current.
  fresh: boolean
  backups: HostSection<HostBackups>
  failedUnits: HostSection<FailedUnit[]>
  monitor: HostSection<MonitorItem[]>
}

// The rest of it, which only the page of the system shows.
export type Release = { component: string; commit: string; generation: number; status: string; code: string; at: string; clearsAt: string | null; deadlineAt: string | null }
export type Component = { component: string; code: string; active: string | null; receipt: string | null; receiptStatus: string | null; matches: boolean | null }
// Bytes.
export type Capacity = Record<'disk' | 'memory' | 'swap', { total: number; available: number }>
export type SystemState = HostState & {
  releases: HostSection<Release[]>
  components: HostSection<Component[]>
  schemas: HostSection<{ schema: string; version: number }[]>
  files: HostSection<{ count: number; commit: string | null }>
  capacity: HostSection<Capacity>
}

const emittersOf = (payload: unknown) => list(row)(row(payload).emitters)
const isOwn = ({ emitter }: { emitter?: unknown }) => emitter === EMITTER

// Null: the server sent nothing since the backend started, or for 24 hours.
export function parseHostState(payload: unknown): HostState | null {
  const own = emittersOf(payload).find(isOwn)
  if (!own) return null
  const sections = row(own.sections)
  return {
    generatedAt: instant(own.generated_at), fresh: flag(own.fresh),
    backups: section(readBackups)(sections.backups),
    failedUnits: section(itemsOf(readUnit))(sections.failed_units),
    monitor: section(itemsOf(readAlarm))(sections.monitor),
  }
}

// `others`: the emitters that are not the server, which no page shows.
export function parseSystemState(payload: unknown): { system: SystemState | null; others: number } {
  const emitters = emittersOf(payload), own = emitters.find(isOwn), host = parseHostState(payload)
  const others = emitters.filter(emitter => !isOwn(emitter)).length
  if (!own || !host) return { system: null, others }
  const sections = row(own.sections)
  return { others, system: {
    ...host,
    releases: section(itemsOf(readRelease))(sections.release_requests),
    components: section(itemsOf(readComponent))(sections.components),
    schemas: section(itemsOf(value => { const item = row(value); return { schema: code(item.schema), version: count(item.version) } }))(sections.schemas),
    files: section(data => ({ count: list(row)(row(data).helpers).length, commit: nullable(sha)(row(data).source_sha) }))(sections.infra),
    capacity: section(readCapacity)(sections.host),
  } }
}

const itemsOf = <T>(read: Reader<T>): Reader<T[]> => data => list(read)(row(data).items)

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
  return { backup: readResult(data.backup), restore: readResult(data.restore), restoreMatchesBackup: nullable(flag)(data.restore_matches_backup),
    maintenance: readResult(data.maintenance), withinLimit: nullable(flag)(data.repository_within_limit) }
}
const readAlarm: Reader<MonitorItem> = value => {
  const item = row(value)
  return { kind: code(item.kind), code: code(item.code), at: instant(item.utc), pending: flag(item.pending) }
}
// A name of systemd can have an @, which is not in a code.
const readUnit: Reader<FailedUnit> = value => {
  const item = row(value), unit = text(item.unit)
  return { unit: /^[A-Za-z0-9][A-Za-z0-9_.@:-]{0,140}$/.test(unit) ? unit : 'unknown', since: nullable(instant)(item.since) }
}
const sha: Reader<string> = value => {
  if (!/^[0-9a-f]{40}$/.test(text(value))) throw new MalformedAnswer('A commit is not a commit.')
  return value as string
}
const readRelease: Reader<Release> = value => {
  const item = row(value)
  return { component: code(item.component), commit: sha(item.commit_sha), generation: count(item.generation), status: code(item.status), code: code(item.code),
    at: instant(item.utc), clearsAt: nullable(instant)(item.expected_clear_at), deadlineAt: nullable(instant)(item.deadline_at) }
}
const readComponent: Reader<Component> = value => {
  const item = row(value)
  return { component: code(item.component), code: code(item.code), active: nullable(sha)(item.active_sha), receipt: nullable(sha)(item.receipt_sha),
    receiptStatus: nullable(code)(item.receipt_status), matches: nullable(flag)(item.current_matches_receipt) }
}
const readCapacity: Reader<Capacity> = value => {
  const data = row(value), of = (total: string, available: string) => ({ total: count(data[total]), available: count(data[available]) })
  return { disk: of('disk_total_bytes', 'disk_available_bytes'), memory: of('memory_total_bytes', 'memory_available_bytes'), swap: of('swap_total_bytes', 'swap_free_bytes') }
}
