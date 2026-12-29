import { flag, identifier, instant, list, MalformedAnswer, nullable, oneOf, row, text, type Reader } from './shape'

// GET /v1/admin/ai-access/switches. The doors are a closed list: what an AI may reach is not a
// place to guess, so a new one makes the answer malformed until this page can name it.

export const AI_CHANNELS = ['site', 'connector'] as const
export type AiChannel = typeof AI_CHANNELS[number]
export type AiKind = 'tool' | 'data'
export type AiSwitch = { channel: AiChannel; on: boolean; /** False: no licence is known to let this data go to an AI. A warning, not a lock. */ licensed: boolean; changed_at: string | null }
export type AiSwitchRow = { kind: AiKind; key: string; label: string; description: string; /** The kinds of data that a tool needs, all of them on, to be offered. */ needs: string[]; switches: Record<AiChannel, AiSwitch> }
export type AiSwitchList = { /** The brake of the site assistant on the server. The other door has its own. */ stopped: boolean; doors: Record<AiChannel, 'qa' | 'internal' | 'released'>; rows: AiSwitchRow[] }

const channel = oneOf(...AI_CHANNELS)

/** One of each door, no more and no less. */
function byDoor<T extends { channel: AiChannel }>(items: T[]): Record<AiChannel, T> {
  const found = Object.fromEntries(items.map(item => [item.channel, item])) as Record<AiChannel, T>
  if (items.length !== AI_CHANNELS.length || AI_CHANNELS.some(name => !found[name])) throw new MalformedAnswer('Not one of each door.')
  return found
}

const readSwitch: Reader<AiSwitch> = value => {
  const item = row(value)
  return { channel: channel(item.channel), on: flag(item.on), licensed: flag(item.licensed), changed_at: nullable(instant)(item.changed_at) }
}

const readRow: Reader<AiSwitchRow> = value => {
  const item = row(value)
  return { kind: oneOf('tool', 'data')(item.kind), key: identifier(item.key), label: text(item.label), description: text(item.description), needs: list(identifier)(item.needs), switches: byDoor(list(readSwitch)(item.switches)) }
}

const readDoor = (value: unknown) => {
  const item = row(value)
  return { channel: channel(item.channel), state: oneOf('qa', 'internal', 'released')(item.state) }
}

export function parseAiSwitches(payload: unknown): AiSwitchList {
  const answer = row(payload), doors = byDoor(list(readDoor)(answer.doors))
  return { stopped: flag(answer.stopped), doors: { site: doors.site.state, connector: doors.connector.state }, rows: list(readRow)(answer.rows) }
}
