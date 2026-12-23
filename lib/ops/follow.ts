import type { Reason, TickerRequest, TickerRequests } from '../answers/tickers-requests'
import { registryName } from './names'
import type { ReadState } from './read'
import type { Refusal } from './refusal'
import type { LateRun, Run, Runs } from './runs'

// How an onboarding or a rejection ended. The run only says that it is over: the registry
// proves the result, when it was read after the run ended and the entry is not the one read
// right before the request. So a page reads the runs first and the registry after them. The
// clock of the browser is never used.

export type FollowRequest = {
  action: 'onboard' | 'reject'
  registryKey: string
  // The `updated_at` of the entry read right before the request. Null: there was no entry.
  updatedAt: string | null
  // The time of the server in that reading.
  readAt: string
  // Null when the answer had none, and for each ticker of a bulk request: the id it
  // returns is the one of the parent.
  runId: string | null
}

export type Followed = {
  // The words of the component that shows a write. `completed` is the only good end.
  phase: 'accepted' | 'running' | 'completed' | 'failed' | 'refused' | 'rejected' | 'suspended' | 'not_applied' | 'unknown'
  lines: string[]
  startedAt: string | null
  // The run was refused, which is not a failure. The page writes it, so `lines` is empty.
  refusal: Refusal | null
  // The ticker loaded, and the run of its scorecard was refused.
  scorecardRefusal: Refusal | null
  // Why the ticker was rejected.
  reason: Reason | null
  // Show the link to the ticker.
  checkTicker: boolean
}

// The entry with exactly this key. Null: the whole answer was read without it.
// Undefined: not known, because it was not read or was cut.
export function registryEntry(reading: ReadState<TickerRequests>, registryKey: string): TickerRequest | null | undefined {
  if (reading.state !== 'ok') return undefined
  return reading.data.items.find(({ registry_key }) => registry_key === registryKey) ?? (reading.data.next_cursor === null ? null : undefined)
}

const after = (instant: string | null, readAt: string) => instant !== null && Date.parse(instant) > Date.parse(readAt)

// The name the backend and the bulk run give to a run.
const nameOf = ({ action, registryKey }: FollowRequest) => `${action === 'onboard' ? 'onboard' : 'remove'}-${registryKey.toLowerCase().replace(/[| ]/g, '-')}`

// By its id, or by its name.
function findRun({ latest, earlier, late }: Runs, request: FollowRequest): Run | LateRun | undefined {
  const { runId, readAt } = request, runs = [...latest?.runs ?? [], ...earlier?.runs ?? []]
  if (runId) return [...runs, ...late?.runs ?? []].find(({ id }) => id === runId)
  const name = nameOf(request)
  return runs.find(run => run.name === name && after(run.startedAt, readAt)) ?? late?.runs.find(run => run.name === name && after(run.expectedAt, readAt))
}

// The list goes back to that moment, so a run of after it would be there.
const reaches = (list: { more: boolean } | null | undefined, times: (string | null)[], readAt: string) => list != null && (!list.more || times.some(time => time !== null && !after(time, readAt)))

// No run of this request exists: not one that started, and not one that still waits to start,
// which is only in the late ones. Another run of the same name that is not over is no proof.
function hasNoRun({ latest, earlier, late }: Runs, request: FollowRequest): boolean {
  const { readAt } = request, name = nameOf(request)
  return reaches(latest, latest?.runs.map(({ startedAt }) => startedAt) ?? [], readAt)
    && reaches(late, late?.runs.map(({ expectedAt }) => expectedAt) ?? [], readAt) && late?.from != null && !after(late.from, readAt)
    && ![...latest?.runs ?? [], ...earlier?.runs ?? [], ...late.runs].some(run => run.name === name && run.state.ended !== true)
}

function scorecardRefusal({ latest, earlier }: Runs, { normalized_symbol, input_symbol }: TickerRequest, readAt: string): Refusal | null {
  const prefix = `scorecard-build-${(normalized_symbol ?? input_symbol).toLowerCase()}-`
  return [...latest?.runs ?? [], ...earlier?.runs ?? []].find(({ name, refusal, startedAt }) => refusal && after(startedAt, readAt) && name.startsWith(prefix) && /^\d{4}-\d{2}-\d{2}$/.test(name.slice(prefix.length)))?.refusal ?? null
}

const NOT_YET = 'The result is not known yet. Read again.'
const NOT_KNOWN = 'The result is not known. Check the ticker.'
/** The registry and the runs were read after a rejection was sent, and neither has it. */
export const NO_REJECTION = 'The registry was read and shows no rejection.'

// What the registry says now, without saying who did it.
function currentState(ticker: string, entry: TickerRequest | null | undefined): string {
  if (entry === undefined) return `The registry state of ${ticker} is not known yet.`
  if (entry === null) return `${ticker} was not found in the registry.`
  if (entry.status === 'pending_validation') return `${ticker} is still pending.`
  const name = registryName(entry.status)
  return name ? `${ticker} is ${name.toLowerCase()}.` : `The registry state of ${ticker} is not known.`
}

// What an entry that changed says about the request.
function result(action: FollowRequest['action'], ticker: string, entry: TickerRequest): Pick<Followed, 'phase' | 'lines'> {
  const state = currentState(ticker, entry), onboard = action === 'onboard'
  switch (entry.status) {
    case 'active': return onboard ? { phase: 'completed', lines: [state, 'Check its data.'] } : { phase: 'not_applied', lines: [`${ticker} was not changed. It is active.`] }
    case 'rejected': return { phase: onboard ? 'rejected' : 'completed', lines: [`${ticker} was rejected.`] }
    case 'suspended': return onboard ? { phase: 'suspended', lines: [`No data was loaded. ${state}`] } : { phase: 'not_applied', lines: [`${ticker} was not changed. It is suspended.`] }
    // The entry of an onboarding changed and says nothing of its result.
    case 'pending_validation': return { phase: onboard ? 'unknown' : 'not_applied', lines: [state] }
    default: return { phase: 'unknown', lines: [state] }
  }
}

// `request` is null when the browser did not keep it: then the state is shown and is not
// attributed to any request. `entryReadAt` is when the registry was read: its `evaluated_at`
// or, on a backend without it, the time of the server right before that reading.
export function follow({ registryKey, request, entry: read, entryReadAt, runs }: { registryKey: string; request: FollowRequest | null; entry: TickerRequest | null | undefined; entryReadAt: string; runs: ReadState<Runs> }): Followed {
  const ticker = read?.input_symbol ?? registryKey.split('|')[0]
  const base: Followed = { phase: 'unknown', lines: [], startedAt: null, refusal: null, scorecardRefusal: null, reason: null, checkTicker: false }
  if (!request) return { ...base, lines: [currentState(ticker, read)], checkTicker: true }

  const run = runs.state === 'ok' ? findRun(runs.data, request) : undefined
  const startedAt = run && 'startedAt' in run ? run.startedAt : null
  const refusal = run && 'refusal' in run ? run.refusal : null
  if (refusal) return { ...base, phase: 'refused', startedAt, refusal }
  if (run?.state.ended === false) {
    const { status, label } = run.state.status
    const waiting = ['Pending', 'Not started'].includes(label)
    return { ...base, phase: status === 'running' ? 'running' : waiting || status === 'queued' ? 'accepted' : 'unknown', lines: [waiting ? 'Scheduled' : label], startedAt }
  }

  // The flow writes its last row right before it ends, and other rows before that one: what
  // was read earlier than the end is not the result.
  const early = run?.state.ended === true && !('endedAt' in run && run.endedAt && after(entryReadAt, run.endedAt))
  const entry = early ? undefined : read
  const changed = entry ? entry.updated_at !== request.updatedAt : false
  const found: Followed = { ...base, startedAt, checkTicker: true,
    reason: changed && request.action === 'onboard' && entry?.status === 'rejected' ? entry.validation_reason : null,
    scorecardRefusal: changed && request.action === 'onboard' && entry?.status === 'active' && runs.state === 'ok' ? scorecardRefusal(runs.data, entry, request.readAt) : null }

  // Without a run that is known to be over, the registry is a fact and not yet the result.
  if (!run || run.state.ended === null) {
    if (!entry || !changed) {
      const unseen = !run && request.action === 'reject' && entry?.status === 'pending_validation' && after(entryReadAt, request.readAt) && runs.state === 'ok' && hasNoRun(runs.data, request)
      return { ...found, lines: [unseen ? NO_REJECTION : NOT_KNOWN] }
    }
    const why = run ? 'The state of this run is not known.' : runs.state === 'ok' && runs.data.latest ? 'The run is no longer listed.' : 'Runs could not be read.'
    return { ...found, lines: [...result(request.action, ticker, entry).lines, why] }
  }
  const unchanged = entry && !changed ? ['The registry has not changed since the request.'] : []
  if (run.state.filter !== 'completed') {
    const failed = run.state.filter === 'failed'
    return { ...found, phase: failed ? 'failed' : 'unknown', lines: [failed ? 'The run failed.' : 'The run was cancelled.', ...unchanged, currentState(ticker, entry)] }
  }
  if (entry === undefined) return { ...found, lines: [early && read !== undefined ? NOT_YET : NOT_KNOWN] }
  if (entry === null) return { ...found, lines: [currentState(ticker, entry)] }
  if (!changed) return { ...found, phase: 'not_applied', lines: [...unchanged, currentState(ticker, entry)] }
  const ended = result(request.action, ticker, entry)
  return { ...found, ...ended, lines: entry.status === 'pending_validation' ? [`The run ended. ${ended.lines[0]}`] : ended.lines }
}
