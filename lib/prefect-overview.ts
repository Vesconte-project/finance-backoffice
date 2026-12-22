import { readOperation } from './admin-api/server'
import { asRecord } from './payload'

export const PREFECT_FALLBACK_UI_URL = 'https://prefect.vesconte.com'

export type PrefectWorkPool = {
  name: string
  status: string
  isPaused: boolean | null
}

export type PrefectDeployment = {
  name: string
  displayName: string
  workPoolName: string
  nextRunAt: string
  lastRunState: string
  lastRunAt: string
  hasSchedule: boolean
  url: string
}

export type PrefectScheduledRun = {
  name: string
  deploymentName: string
  expectedStartTime: string
  stateName: string
  url: string
}

export type PrefectRecentRun = {
  name: string
  deploymentName: string
  stateName: string
  startTime: string
  endTime: string
  url: string
}

export type PrefectRecentFailure = {
  name: string
  deploymentName: string
  stateName: string
  startTime: string
  endTime: string
  message: string
  url: string
}

const SECTIONS = {
  workPools: 'work pools', deployments: 'deployments', scheduledRuns: 'scheduled runs', recentRuns: 'recent runs', recentFailures: 'recent failures',
}
export type PrefectSection = keyof typeof SECTIONS

export type PrefectOverview = {
  uiUrl: string
  errors: string[]
  workPools: PrefectWorkPool[]
  deployments: PrefectDeployment[]
  scheduledRuns: PrefectScheduledRun[]
  recentRuns: PrefectRecentRun[]
  recentFailures: PrefectRecentFailure[]
  // False when an empty list proves nothing: the backend reported an error, which
  // leaves the list it could not read empty, or the list is missing.
  emptyIsProven: Record<PrefectSection, boolean>
}

export async function loadPrefectOverview(): Promise<PrefectOverview> {
  return normalizePrefectOverview(await readOperation('prefect.overview', {}))
}

export function normalizePrefectOverview(payload: unknown): PrefectOverview {
  const record = asRecord(payload) ?? {}
  const errors = readErrors(record.errors)
  const lists: Record<PrefectSection, unknown> = {
    workPools: record.workPools ?? record.work_pools,
    deployments: record.deployments,
    scheduledRuns: record.scheduledRuns ?? record.upcomingScheduledRuns,
    recentRuns: record.recentRuns,
    recentFailures: record.recentFailures,
  }
  const proven = (section: PrefectSection) => Array.isArray(lists[section]) && Array.isArray(record.errors) && errors.length === 0

  // A row without a name is kept: dropping it would lower the count.
  return {
    uiUrl: readString(record, ['uiUrl', 'ui_url']) || PREFECT_FALLBACK_UI_URL,
    errors,
    workPools: readList(lists.workPools).map(normalizeWorkPool),
    deployments: readList(lists.deployments).map(normalizeDeployment),
    scheduledRuns: readList(lists.scheduledRuns).map(normalizeScheduledRun),
    recentRuns: readList(lists.recentRuns).map(normalizeRecentRun),
    recentFailures: readList(lists.recentFailures).map(normalizeRecentFailure),
    emptyIsProven: { workPools: proven('workPools'), deployments: proven('deployments'), scheduledRuns: proven('scheduledRuns'),
      recentRuns: proven('recentRuns'), recentFailures: proven('recentFailures') },
  }
}

// The count of a section as the page may state it. Zero is stated only when the list
// was really read, and only then is it good news for the failures.
export function sectionSummary(overview: PrefectOverview, section: PrefectSection): { value: string; tone?: 'green' | 'red'; emptyLabel: string } {
  const count = overview[section].length
  const failures = section === 'recentFailures'
  if (count) return { value: String(count), tone: failures ? 'red' : undefined, emptyLabel: '' }
  if (overview.emptyIsProven[section]) return { value: '0', tone: failures ? 'green' : undefined, emptyLabel: `No ${SECTIONS[section]} returned.` }
  return { value: 'Unknown', emptyLabel: `${SECTIONS[section][0].toUpperCase()}${SECTIONS[section].slice(1)} could not be confirmed.` }
}

function normalizeWorkPool(value: unknown): PrefectWorkPool {
  if (typeof value === 'string') {
    return { name: value, status: '', isPaused: null }
  }
  const record = asRecord(value) ?? {}
  return {
    name: readString(record, ['name', 'workPoolName', 'work_pool_name']),
    status: readString(record, ['status']),
    isPaused: readBoolean(record, ['isPaused', 'is_paused']),
  }
}

function normalizeDeployment(value: unknown): PrefectDeployment {
  const record = asRecord(value) ?? {}
  const name = readString(record, ['name', 'deploymentName', 'deployment_name'])
  return {
    name,
    displayName: readString(record, ['displayName', 'display_name']) || name,
    workPoolName: readString(record, ['workPoolName', 'work_pool_name']),
    nextRunAt: readString(record, ['nextRunAt', 'next_run_at']),
    lastRunState: readString(record, ['lastRunState', 'last_run_state']),
    lastRunAt: readString(record, ['lastRunAt', 'last_run_at']),
    hasSchedule: record.hasSchedule === true || record.has_schedule === true,
    url: readString(record, ['url']),
  }
}

function normalizeScheduledRun(value: unknown): PrefectScheduledRun {
  const record = asRecord(value) ?? {}
  return {
    name: readString(record, ['name', 'flowRunName', 'flow_run_name']),
    deploymentName: readString(record, ['deploymentName', 'deployment_name']),
    expectedStartTime: readString(record, ['expectedStartTime', 'expected_start_time']),
    stateName: readString(record, ['stateName', 'state_name']),
    url: readString(record, ['url']),
  }
}

function normalizeRecentRun(value: unknown): PrefectRecentRun {
  const record = asRecord(value) ?? {}
  return {
    name: readString(record, ['name', 'flowRunName', 'flow_run_name']),
    deploymentName: readString(record, ['deploymentName', 'deployment_name']),
    stateName: readString(record, ['stateName', 'state_name']),
    startTime: readString(record, ['startTime', 'start_time', 'expectedStartTime', 'expected_start_time']),
    endTime: readString(record, ['endTime', 'end_time']),
    url: readString(record, ['url']),
  }
}

function normalizeRecentFailure(value: unknown): PrefectRecentFailure {
  if (typeof value === 'string') {
    return { name: '', deploymentName: '', stateName: '', startTime: '', endTime: '', message: value, url: '' }
  }
  const record = asRecord(value) ?? {}
  return {
    name: readString(record, ['name', 'flowRunName', 'flow_run_name']),
    deploymentName: readString(record, ['deploymentName', 'deployment_name']),
    stateName: readString(record, ['stateName', 'state_name']),
    startTime: readString(record, ['startTime', 'start_time']),
    endTime: readString(record, ['endTime', 'end_time']),
    message: readString(record, ['message', 'error', 'stateMessage', 'state_message']),
    url: readString(record, ['url']),
  }
}

function readList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function readErrors(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map((item) => {
    if (typeof item === 'string' && item.trim()) return item.trim()
    const record = asRecord(item)
    return (record && readString(record, ['message', 'error', 'detail'])) || 'The backend reported an error without a message.'
  })
}

function readString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  }
  return ''
}

function readBoolean(record: Record<string, unknown>, keys: string[]): boolean | null {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'boolean') return value
  }
  return null
}

