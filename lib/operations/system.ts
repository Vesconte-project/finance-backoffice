import { OPERATIONS } from '../admin-api/operations'
import { parsePrefectOverview, type WorkPool } from '../answers/prefect-overview'
import { isCode, list, MalformedAnswer, nullable, oneOf, row, text, type Reader } from '../answers/shape'
import type { BackendContract } from '../backend-contract'
import type { StatusView } from '../ui/status'
import { isPartial } from './host'
import type { Capacity, Component, HostSection, MonitorItem, Release, SystemState } from './operational-state'

// The facts of the page of the system, apart from how they are drawn.

// ---- Host alarms

// `code`: in Mono. `at`: when the monitor looked. `text` says what the state does not.
export type AlarmFact = { status: StatusView | null; text: string | null; code: string | null; at: string }
export type AlarmKind = { kind: string; label: string; facts: AlarmFact[] }
const KINDS = new Map([['stuck-run', 'Stuck runs'], ['disk', 'Disk'], ['worker-memory', 'Worker memory']])

function alarmFact({ kind, code, at, pending }: MonitorItem): AlarmFact {
  if (pending) return { status: { status: 'queued', label: 'Older alert' }, text: 'An older host alert is waiting to be sent. It may have passed.', code, at }
  if (code === 'OK') return { status: null, text: 'No alarm', code: null, at }
  if (code === 'unknown' || code.includes('UNAVAILABLE')) return { status: { status: 'unknown' }, text: null, code, at }
  if (kind === 'stuck-run' && code === 'RUN_PROCESS_ABSENT') return { status: { status: 'stuck' }, text: 'A run is stuck. Pipeline not named.', code, at }
  if (kind === 'stuck-run' && code === 'RUN_HEARTBEAT_ABSENT') return { status: { status: 'stuck_suspected' }, text: 'A run may be stuck. Its heartbeat stopped.', code, at }
  return { status: { status: 'failed', label: 'Alarm' }, text: null, code, at }
}

// Every kind has a line. One without facts was not checked.
export function alarmKinds(items: readonly MonitorItem[]): AlarmKind[] {
  const kinds = [...new Set([...KINDS.keys(), ...items.map(({ kind }) => kind)])]
  return kinds.map(kind => ({ kind, label: KINDS.get(kind) ?? 'Other alarm', facts: items.filter(item => item.kind === kind).map(alarmFact) }))
}

// ---- Releases and components

// `verified` says that the watch of a release ended well. It does not say what is installed.
const RELEASES = new Map<string, StatusView | string>([
  ['verified', 'Verified'], ['expired', 'Expired'], ['superseded', 'Superseded'], ['accepted', { status: 'queued', label: 'Accepted' }], ['deferred', { status: 'queued', label: 'Deferred' }],
  ['failed', { status: 'failed' }], ['failed-rolled-back', { status: 'failed', label: 'Rolled back' }], ['failed-rollback-incomplete', { status: 'failed', label: 'Rollback incomplete' }],
])
// A word goes in quiet text. A status that is not known here is not verified.
export const releaseState = (status: string): StatusView | string => RELEASES.get(status) ?? { status: 'unknown' }
// Whether something is still to happen. Null: the status is not known here.
export const isOpen = ({ status }: Release): boolean | null => RELEASES.has(status) ? ['accepted', 'deferred'].includes(status) : null

export const matchState = ({ matches }: Component): StatusView | string =>
  matches === null ? { status: 'unknown' } : matches ? 'Matches its receipt' : { status: 'failed', label: 'Does not match its receipt' }

// ---- Which section goes first

export type HostSectionName = 'units' | 'alarms' | 'recovery' | 'releases' | 'components'
type Rank = 0 | 1 | 2 // A problem, something not verified, neither.

const isBad = (state: StatusView | string) => typeof state !== 'string' && ['failed', 'stuck'].includes(state.status)
const isUnsure = (state: StatusView | string) => typeof state !== 'string' && ['unknown', 'stuck_suspected'].includes(state.status)
const worst = (states: readonly (StatusView | string)[]): Rank => states.some(isBad) ? 0 : states.some(isUnsure) ? 1 : 2

function rankOf<T>(section: HostSection<T>, rank: (data: T) => Rank): Rank {
  const own = section.data === null ? 1 : rank(section.data)
  return own === 2 && isPartial(section) ? 1 : own
}

// The sections that can have a problem, in the order of the page.
export function hostOrder({ failedUnits, monitor, backups, releases, components }: SystemState): HostSectionName[] {
  const ranks: [HostSectionName, Rank][] = [
    ['units', rankOf(failedUnits, units => units.length ? 0 : 2)],
    ['alarms', rankOf(monitor, items => worst(alarmKinds(items).flatMap(({ facts }) => facts.length ? facts.map(({ status }) => status ?? '') : [{ status: 'unknown' }])))],
    ['recovery', rankOf(backups, ({ backup, restore, maintenance, restoreMatchesBackup, withinLimit }) => {
      const results = [backup.result, restore.result, maintenance.result]
      if (results.includes('failed') || withinLimit === false) return 0
      return results.includes(null) || withinLimit === null || !restoreMatchesBackup ? 1 : 2
    })],
    ['releases', rankOf(releases, items => worst(items.map(({ status }) => releaseState(status))))],
    ['components', rankOf(components, items => worst(items.map(matchState)))],
  ]
  return ranks.sort(([, a], [, b]) => a - b).map(([name]) => name)
}

// ---- Capacity

// "87 GB of 201 GB available". Null: not known. No limit was decided, so it has no colour.
export function capacityText({ total, available }: Capacity[keyof Capacity]): string | null {
  if (!total || available > total) return null
  const gigabytes = (bytes: number) => `${(bytes / 1e9).toLocaleString('en-US', { maximumFractionDigits: 1 })} GB`
  return `${gigabytes(available)} of ${gigabytes(total)} available`
}

// ---- Prefect

// `unnamed`: deployments that are missing and whose name could not be read.
export type WorkPools = { generatedAt: string; pools: WorkPool[] | null; missing: string[]; unnamed: number }

export function parseWorkPools(payload: unknown): WorkPools {
  const { generatedAt, workPools, missingDeployments } = parsePrefectOverview(payload)
  const reported = list(text)(row(payload).errors).filter(error => error.startsWith('Expected Prefect deployment not found:')).length
  return { generatedAt, pools: workPools && [...workPools].sort((a, b) => Number(b.isPaused) - Number(a.isPaused)), missing: missingDeployments, unnamed: reported - missingDeployments.length }
}

// ---- Backend contract

const USED = Object.values(OPERATIONS)

/** The operations of the backoffice that this backend does not have. */
export function notServed({ operations }: BackendContract): string[] {
  const served = new Set(operations.map(({ method, path }) => `${method} ${path}`))
  return [...new Set(USED.map(({ method, path }) => `${method} ${path}`))].filter(operation => !served.has(operation))
}

/** The permissions the backoffice uses and this person does not have. */
export const notGranted = (permissions: readonly string[]): string[] =>
  [...new Set(USED.flatMap(operation => operation.permissions))].filter(permission => !permissions.includes(permission))

// ---- Configuration

// `set`: false when the process has no value for it. A value that is not one word is not known.
export type Setting = { key: string; group: string; value: string | null; set: boolean; commit: boolean }
const GROUPS = new Map([['feature', 'Features'], ['limit', 'Limits'], ['release', 'Release']])

const readValue = (value: unknown, unit: string | null): string | null => {
  if (value === null) return null
  if (typeof value === 'boolean') return value ? 'On' : 'Off'
  if (typeof value === 'number' && Number.isFinite(value)) return `${value.toLocaleString('en-US')}${unit ? ` ${unit}` : ''}`
  if (typeof value === 'string') return isCode(value) ? value : null
  throw new MalformedAnswer('A setting has a value that is not one.')
}
const readSetting: Reader<Setting> = value => {
  const item = row(value), key = text(item.key), group = text(item.group), unit = nullable(oneOf('seconds', 'bytes', 'requests'))(item.unit)
  if (!isCode(key) || !isCode(group)) throw new MalformedAnswer('A setting has no name.')
  const read = readValue(item.value, unit)
  return { key, group, value: read, set: item.value !== null, commit: read !== null && /^[0-9a-f]{32,64}$/.test(read) }
}

/** The settings of the process that answered, in the groups of the backend. */
export function parseConfiguration(payload: unknown): { key: string; label: string; settings: Setting[] }[] {
  const settings = list(readSetting)(row(payload).items)
  return [...new Set([...GROUPS.keys(), ...settings.map(({ group }) => group)])]
    .map(key => ({ key, label: GROUPS.get(key) ?? 'Other', settings: settings.filter(({ group }) => group === key) }))
    .filter(group => group.settings.length)
}
