/**
 * The closed vocabulary of states (one word and one mark each). A value outside it is
 * `unknown`: it never reads as healthy, finished or failed.
 */
export const STATUSES = [
  'failed', 'stuck', 'stuck_suspected', 'missed', 'false_success', 'stale', 'missing',
  'unknown', 'partial', 'refused', 'running', 'queued', 'normal',
] as const

export type Status = (typeof STATUSES)[number]

/** Facts without a mark. None of them says that the data is good. */
export const NORMAL_LABELS = ['Completed', 'Wrote rows', 'Off', 'None', 'Free'] as const

export type NormalLabel = (typeof NORMAL_LABELS)[number]

export type MarkName = Exclude<Status, 'normal'>

/** `bad`: a confirmed failure, gap or delay. `ink`: everything else that needs a mark. */
export type StatusTone = 'bad' | 'ink' | 'quiet'

/** What a page passes around: `normal` has no word of its own, so it must bring one. */
export type StatusView =
  | { status: MarkName; label?: string }
  | { status: 'normal'; label: NormalLabel }

const WORDS: Record<MarkName, { word: string; tone: StatusTone }> = {
  failed: { word: 'Failed', tone: 'bad' },
  stuck: { word: 'Stuck', tone: 'bad' },
  stuck_suspected: { word: 'Possibly stuck', tone: 'ink' },
  missed: { word: 'Missed run', tone: 'bad' },
  false_success: { word: 'No new data', tone: 'bad' },
  stale: { word: 'Behind', tone: 'bad' },
  missing: { word: 'Missing', tone: 'bad' },
  unknown: { word: 'Not verified', tone: 'ink' },
  partial: { word: 'Partial', tone: 'ink' },
  refused: { word: 'Refused', tone: 'ink' },
  running: { word: 'Running', tone: 'ink' },
  queued: { word: 'Queued', tone: 'ink' },
}

export function isStatus(value: unknown): value is Status {
  return (STATUSES as readonly unknown[]).includes(value)
}

/**
 * Reads a status from outside the type system. `raw` keeps what was refused, for the
 * detail panel; it is null when the value was recognised or absent. Backend words such
 * as `FAILED` are not statuses: translate them first.
 */
export function parseStatus(value: unknown): { status: Status; raw: string | null } {
  if (isStatus(value)) return { status: value, raw: null }
  if (value === null || value === undefined) return { status: 'unknown', raw: null }
  return { status: 'unknown', raw: typeof value === 'string' ? value : JSON.stringify(value) ?? String(value) }
}

/** The word, tone and mark to draw. A `normal` without one of its words is not verified. */
export function describeStatus(view: { status: unknown; label?: string }): {
  status: Status
  word: string
  tone: StatusTone
  mark: MarkName | null
} {
  const { status } = parseStatus(view.status)
  const label = view.label?.trim()
  if (status === 'normal') {
    if (label && (NORMAL_LABELS as readonly string[]).includes(label)) return { status, word: label, tone: 'quiet', mark: null }
    return { status: 'unknown', word: WORDS.unknown.word, tone: WORDS.unknown.tone, mark: 'unknown' }
  }
  // An unrecognised status loses its label too: the label described something we cannot read.
  const recognised = isStatus(view.status)
  return { status, word: (recognised && label) || WORDS[status].word, tone: WORDS[status].tone, mark: status }
}
