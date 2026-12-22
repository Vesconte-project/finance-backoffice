// A run that admission refused never ran, so it is not a failure. The later backend says
// it (C2, `outcome` and `run_refused`). Before that, only the whole message of the run
// proves it, and that message stays in the server.

export const UNRECOGNIZED = 'UNRECOGNIZED'

const NOT_CHECKED = 'Admission could not be checked, so the run was refused.'
// Null: the code says enough. MAINTENANCE_REPAIR_FAILED is a real failure and
// MAINTENANCE_YIELDED ends well, so neither is here.
const MAINTENANCE: Record<string, string | null> = {
  MAINTENANCE_FORBIDDEN_WINDOW: null, MAINTENANCE_UNSUPERVISED_WINDOW: null, MAINTENANCE_ACTIVE_FLOW: null, MAINTENANCE_SCHEDULE_WITHIN_MARGIN: null,
  MAINTENANCE_ATLAS_ACTIVE: null, MAINTENANCE_DURATION_UNKNOWN: null, MAINTENANCE_WINDOW_INVALID: null, MAINTENANCE_DEPLOYMENT_REQUIRED: null,
  MAINTENANCE_POLICY_UNAVAILABLE: NOT_CHECKED, MAINTENANCE_PREFECT_API_UNAVAILABLE: NOT_CHECKED,
  MAINTENANCE_SCHEDULE_UNAVAILABLE: NOT_CHECKED, MAINTENANCE_ATLAS_STATE_UNAVAILABLE: NOT_CHECKED,
}
const MANUAL_DAILY: Record<string, string | null> = {
  manual_daily_utc_window_required: 'The window must be in UTC.',
  manual_daily_window_exceeds_four_hours: 'The window must be longer than zero and at most four hours.',
  manual_daily_outside_window: 'The run was outside its window.',
  manual_daily_approval_reference_required: 'The approval reference was missing or not valid.',
  manual_daily_future_logical_date: 'The requested date is in the future.',
  manual_daily_insufficient_duration: 'Not enough time was left in the window.',
  manual_daily_requires_standalone_prefect_deployment_run: 'The run must be started by hand from its deployment.',
  manual_daily_logical_date_conflict: 'The end date and the build date are different.',
  manual_daily_date_range_invalid: 'The start date is after the build date.',
}
const TEXTS = new Map(Object.entries({ ...MAINTENANCE, ...MANUAL_DAILY }))

// The codes that an older backend could give as the reason of a pipeline.
export const REFUSED_REASONS: readonly string[] = Object.keys(MAINTENANCE)

// The reason decides, never the prefix of a code.
export const isRefused = (reason: string): boolean => reason === 'run_refused' || REFUSED_REASONS.includes(reason)

// A code of the lists, or UNRECOGNIZED.
export const refusalCode = (code: string | null | undefined): string => code && TEXTS.has(code) ? code : UNRECOGNIZED

// Anchored at both ends: a failure that only quotes a refusal is still a failure.
const MESSAGE = /^Flow run encountered an exception: ManualRunRefused: (MAINTENANCE_[A-Z_]+)$/

// The code of the refusal that this message is, or null when it is not one.
export function refusalInMessage(message: string | null | undefined): string | null {
  const match = MESSAGE.exec(message ?? '')
  return match && refusalCode(match[1])
}

// `code` goes in Mono with the text below. Without a code only the text is shown.
export type Refusal = { code: string | null; text: string | null }

export function describeRefusal(code: string | null | undefined): Refusal {
  if (!code) return { code: null, text: 'Code not known' }
  const text = TEXTS.get(code)
  return text === undefined ? { code: null, text: 'Unrecognized code' } : { code, text }
}
