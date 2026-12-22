import type { StatusView } from './status'

/**
 * Where a write is, from the moment it was accepted. Closed list: anything else is
 * `unknown`. Only `completed` means that the run ended as asked, and not even that proves
 * new data.
 */
export const ACTION_PHASES = [
  'accepted', 'running', 'completed', 'failed', 'refused', 'rejected', 'suspended', 'not_applied', 'unknown',
] as const

export type ActionPhase = (typeof ACTION_PHASES)[number]

/** Backend words are not phases: translate them first. */
export function parseActionPhase(value: unknown): { phase: ActionPhase; raw: string | null } {
  if ((ACTION_PHASES as readonly unknown[]).includes(value)) return { phase: value as ActionPhase, raw: null }
  if (value === null || value === undefined) return { phase: 'unknown', raw: null }
  return { phase: 'unknown', raw: typeof value === 'string' ? value : JSON.stringify(value) ?? String(value) }
}

/** An unknown phase is not final: the write may still be running. */
export function isFinalPhase(phase: ActionPhase): boolean {
  return phase !== 'accepted' && phase !== 'running' && phase !== 'unknown'
}

const VIEWS: Record<ActionPhase, { status: StatusView; sentence: string }> = {
  accepted: { status: { status: 'queued', label: 'Accepted' }, sentence: 'The request was accepted. It is not finished.' },
  running: { status: { status: 'running' }, sentence: 'The run is in progress.' },
  completed: { status: { status: 'normal', label: 'Completed' }, sentence: 'The run finished. That does not prove new data.' },
  failed: { status: { status: 'failed' }, sentence: 'The run failed.' },
  refused: { status: { status: 'refused' }, sentence: 'The run was refused. The code is below.' },
  rejected: { status: { status: 'refused', label: 'Rejected' }, sentence: 'The ticker was rejected.' },
  suspended: { status: { status: 'refused', label: 'Suspended' }, sentence: 'No data was loaded.' },
  not_applied: { status: { status: 'refused', label: 'Not changed' }, sentence: 'The run finished without making the change.' },
  unknown: { status: { status: 'unknown' }, sentence: 'The state could not be read. Check before you send it again.' },
}

export function describeAction(phase: ActionPhase) {
  return VIEWS[phase]
}
