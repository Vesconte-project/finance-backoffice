import type { Followed, FollowRequest } from '../ops/follow'
import { isFinalPhase } from '../ui/action'

// A write this browser made and still follows. It is kept in the session of the tab, because
// the backend does not say which request changed an entry.

// `answered`: the backend said that it accepted the request. `settled`: its end was read, so
// another one can be sent.
export type SentRequest = FollowRequest & { answered: boolean; settled?: true }

const keyOf = (registryKey: string) => `vesconte:follow:${registryKey}`
const isInstant = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value))

// The storage does not tell the tab that writes it.
const watchers = new Set<() => void>()
const changed = () => watchers.forEach(watcher => watcher())
export function watchRequests(watcher: () => void): () => void {
  watchers.add(watcher)
  return () => { watchers.delete(watcher) }
}

export function keepRequest(request: SentRequest): void {
  // Without storage the page shows the entry and does not say who changed it.
  try { sessionStorage.setItem(keyOf(request.registryKey), JSON.stringify(request)) } catch { /* see above */ }
  changed()
}
export function forgetRequest(registryKey: string): void {
  try { sessionStorage.removeItem(keyOf(registryKey)) } catch { /* nothing was kept */ }
  changed()
}
/** The text as it was kept, which is the same value until it changes. */
export function keptRequest(registryKey: string): string | null {
  try { return sessionStorage.getItem(keyOf(registryKey)) } catch { return null }
}

export function parseRequest(kept: string | null, registryKey: string): SentRequest | null {
  try {
    const { action, registryKey: key, updatedAt, readAt, runId, answered, settled } = JSON.parse(kept ?? 'null') as Record<string, unknown>
    if ((action !== 'onboard' && action !== 'reject') || key !== registryKey || !isInstant(readAt) || !(updatedAt === null || isInstant(updatedAt)) || !(runId === null || typeof runId === 'string')) return null
    return { action, registryKey, updatedAt, readAt, runId, answered: answered === true, ...(settled === true ? { settled } : {}) }
  } catch { return null }
}

/** The run is over, whatever it did. */
export const isSettled = ({ phase, lines }: Followed): boolean => isFinalPhase(phase) || lines[0] === 'The run was cancelled.'

const sent = ({ action, registryKey }: SentRequest) => action === 'reject' ? 'Rejection scheduled.' : `Request sent for ${registryKey.split('|')[0]}.`

/** The sentence of a followed write. Undefined: the words of its phase are enough. */
export function followedText({ phase, lines, refusal, scorecardRefusal }: Followed, request: SentRequest | null): string | undefined {
  if (refusal) return refusal.code ? refusal.text ?? 'The run was refused. The code is below.' : `Refused. ${refusal.text}`
  if (!request) return lines.join(' ')
  if (phase === 'running') return undefined
  if (phase === 'accepted') return sent(request)
  const open = phase === 'unknown' && lines.length === 1 && lines[0].startsWith('The result is not known')
  return [
    ...(open ? [request.answered ? sent(request) : "We don't know if it was sent."] : []),
    // Without its id, nothing says that the run was ever in the list: it may not have started.
    ...lines.map(line => !request.runId && line === 'The run is no longer listed.' ? 'The run is not listed.' : line),
    ...(scorecardRefusal ? [`The ticker loaded, but its scorecard was refused: ${scorecardRefusal.code ?? scorecardRefusal.text}.`] : []),
  ].join(' ')
}
