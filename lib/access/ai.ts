import type { ConfirmOutcome } from '@/components/ui/ConfirmDialog'
import { AdminRequestError } from '../admin-api/client'
import type { AiChannel, AiSwitchList, AiSwitchRow } from '../answers/ai-switches'
import { waitText } from '../ui/unread'

// The words of the switches of AI access. A switch never opens a door. A licence that we don’t have is a warning: whoever
// turns the switch decides.

export const DOOR_NAMES: Record<AiChannel, string> = { site: 'Site assistant', connector: 'Connected AIs' }
export const KIND_NAMES = { tool: 'Tools', data: 'Kinds of data' } as const
export const SWITCH_PERMISSION = 'POST /v1/admin/ai-access/switches'

/** The names of the kinds of data that keep a tool from being offered at a door, though it is on. */
export function missingData({ needs }: AiSwitchRow, channel: AiChannel, rows: readonly AiSwitchRow[]): string[] {
  return needs.flatMap(key => {
    const data = rows.find(row => row.kind === 'data' && row.key === key), item = data?.switches[channel]
    return item?.on ? [] : [data?.label ?? key]
  })
}

export function switchWord(row: AiSwitchRow, channel: AiChannel, rows: readonly AiSwitchRow[]): string {
  const { on, licensed } = row.switches[channel]
  return !on ? 'Off' : !licensed ? 'On, no licence' : missingData(row, channel, rows).length ? 'On, needs data' : 'On'
}

/** Whether a kind of data that is on reaches nobody, because no tool sends it. */
export const sentByNone = ({ kind, key }: AiSwitchRow, rows: readonly AiSwitchRow[]) => kind === 'data' && !rows.some(row => row.needs.includes(key))

/** What turning it on or off does, for the question before it. */
export function switchEffect(row: AiSwitchRow, channel: AiChannel, on: boolean, unsent: boolean): string {
  if (!on) return 'No AI can reach this from its next call.'
  return [
    unsent ? 'Nothing goes out yet, because no tool sends this data. The first tool that does will send it.' : 'AIs of the people who use it can reach this from their next call.',
    ...(row.switches[channel].licensed ? [] : ['We know of no licence that lets this data go to an AI. The provider may object or cut our access.']),
  ].join(' ')
}

const OPEN_TO = { qa: 'only in tests', internal: 'to the team only', released: 'to everyone' } as const

/** What limits every switch of the page. */
export function doorNotices({ stopped, doors }: AiSwitchList): string[] {
  return [
    ...(stopped ? [`${DOOR_NAMES.site}: stopped on the server. It answers nothing, whatever is on here.`] : []),
    ...(Object.keys(DOOR_NAMES) as AiChannel[]).filter(channel => doors[channel] !== 'released').map(channel => `${DOOR_NAMES[channel]}: open ${OPEN_TO[doors[channel]]}.`),
  ]
}

/** Only an answer that proves that nothing changed. Any other is not known. */
export function switchFailure(error: unknown): ConfirmOutcome {
  if (!(error instanceof AdminRequestError)) return { outcome: 'unknown' }
  const { state, statusCode, message, retryAfter } = error
  if (state === 'unauthorized') return { outcome: 'failed', message: 'Your session ended. Sign in again.' }
  if (statusCode === 401) return { outcome: 'refused', message: 'The backend did not accept your session. Nothing changed.' }
  if (state === 'rate-limited') return { outcome: 'refused', message: `${waitText(retryAfter, retryAfter !== 0)}.`, retryAfter: retryAfter ?? 60 }
  if (state === 'forbidden') return { outcome: 'refused', message: 'You can’t change this. Ask the owner for this permission.', code: SWITCH_PERMISSION }
  if (state === 'not-found') return { outcome: 'refused', message: 'This backend does not have these switches.' }
  if (state !== 'invalid') return { outcome: 'unknown' }
  return { outcome: 'refused', message: 'The backend refused the change. Nothing changed.', code: message }
}
