import type { Followed, FollowRequest } from '../ops/follow'

// A write this browser made and still follows. It is kept in the session of the tab, because
// the backend does not say which request changed an entry.

// `answered`: the backend said that it accepted the request.
export type SentRequest = FollowRequest & { answered: boolean }

const keyOf = (registryKey: string) => `vesconte:follow:${registryKey}`
const isInstant = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value))

export function keepRequest(request: SentRequest): void {
  // Without storage the page shows the entry and does not say who changed it.
  try { sessionStorage.setItem(keyOf(request.registryKey), JSON.stringify(request)) } catch { /* see above */ }
}
export function forgetRequest(registryKey: string): void {
  try { sessionStorage.removeItem(keyOf(registryKey)) } catch { /* nothing was kept */ }
}
/** The text as it was kept, which is the same value until it changes. */
export function keptRequest(registryKey: string): string | null {
  try { return sessionStorage.getItem(keyOf(registryKey)) } catch { return null }
}

export function parseRequest(kept: string | null, registryKey: string): SentRequest | null {
  try {
    const { action, registryKey: key, updatedAt, readAt, runId, answered } = JSON.parse(kept ?? 'null') as Record<string, unknown>
    if ((action !== 'onboard' && action !== 'reject') || key !== registryKey || !isInstant(readAt) || !(updatedAt === null || isInstant(updatedAt)) || !(runId === null || typeof runId === 'string')) return null
    return { action, registryKey, updatedAt, readAt, runId, answered: answered === true }
  } catch { return null }
}

const SENT = { onboard: 'Request sent.', reject: 'Rejection scheduled.' }

/** The sentence of a followed write. Undefined: the words of its phase are enough. */
export function followedText({ phase, lines, refusal }: Followed, request: SentRequest | null): string | undefined {
  if (refusal) return refusal.code ? refusal.text ?? 'The run was refused. The code is below.' : `Refused. ${refusal.text}`
  if (!request) return lines.join(' ')
  if (phase === 'running') return undefined
  if (phase === 'accepted') return SENT[request.action]
  const open = phase === 'unknown' && lines.length === 1 && lines[0].startsWith('The result is not known')
  return [...(open ? [request.answered ? SENT[request.action] : "We don't know if it was sent."] : []), ...lines].join(' ')
}
