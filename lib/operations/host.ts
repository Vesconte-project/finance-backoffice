import type { OpsPipelines } from '../answers/ops-pipelines'
import { headline } from '../ops/health'
import type { HostSection, HostState } from './operational-state'

// The alarm for stuck runs, from `ops/pipelines`. The monitor does not say which pipeline is
// stuck, so no row is ever blamed. In the order the pages show them.
export type StuckNotice = { key: string; kind: 'confirmed' | 'suspected' | 'waiting' | 'not_read'; seen: string | null }

export function stuckNotices(answer: OpsPipelines): StuckNotice[] {
  const live = answer.alarms.filter(({ pending }) => !pending)
  const ofKind = (kind: 'confirmed' | 'suspected') => live.filter(({ certainty }) => (certainty === 'confirmed') === (kind === 'confirmed'))
    .map(({ observed_at }, index): StuckNotice => ({ key: `host-${kind}-${index}`, kind, seen: observed_at }))
  const suspected = ofKind('suspected')
  // The title also counts a stuck run that only the summary knows of.
  const unlisted = headline(answer.pipelines, answer).suspected > suspected.length
  return [
    ...ofKind('confirmed'), ...suspected, ...(unlisted ? [{ key: 'host-unlisted', kind: 'suspected', seen: null } as const] : []),
    ...(answer.alarms.length > live.length ? [{ key: 'host-waiting', kind: 'waiting', seen: null } as const] : []),
    ...(answer.hostRead ? [] : [{ key: 'host-not-read', kind: 'not_read', seen: answer.sources.host_monitor.observed_at } as const]),
  ]
}

// The other alarms of the host monitor: disk and worker memory. `not_read` wins over
// `none`, and an alarm wins over both.
export type OtherAlarms = { state: 'alarm'; kinds: string[] } | { state: 'none' } | { state: 'waiting' } | { state: 'not_read' }
const OTHER = [['disk', 'Disk'], ['worker-memory', 'Worker memory']] as const

export function otherAlarms({ fresh, monitor }: Pick<HostState, 'fresh' | 'monitor'>): OtherAlarms {
  if (!monitor.data) return { state: 'not_read' }
  const { data } = monitor
  const last = (kind: string) => data.filter(item => item.kind === kind && !item.pending)
  const isUnread = (code: string) => code.includes('UNAVAILABLE') || code === 'unknown'
  const kinds = OTHER.filter(([kind]) => last(kind).some(({ code }) => code !== 'OK' && !isUnread(code))).map(([, name]) => name)
  if (kinds.length) return { state: 'alarm', kinds }
  const waits = (kind: string) => data.some(item => item.kind === kind && item.pending)
  if (!fresh || isPartial(monitor) || OTHER.some(([kind]) => last(kind).some(({ code }) => isUnread(code)) || !last(kind).length && !waits(kind))) return { state: 'not_read' }
  return OTHER.some(([kind]) => waits(kind)) ? { state: 'waiting' } : { state: 'none' }
}

// An empty list proves it only in a whole reading that is still current.
export const noUnitFailed = ({ fresh, failedUnits }: Pick<HostState, 'fresh' | 'failedUnits'>): boolean => fresh && !isPartial(failedUnits) && failedUnits.data?.length === 0

// Observed, but not whole. Without the commit, the list of host files is still whole.
export const isPartial = ({ code, data }: HostSection<unknown>): boolean => data !== null && !['OBSERVED', 'INFRA_SOURCE_SHA_UNRECORDED'].includes(code)
