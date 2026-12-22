import { parseTickerRequests, type TickerRequest } from '../answers/tickers-requests'
import { row, flag, text, absent, UnavailableAnswer } from '../answers/shape'
import { registryEntry } from '../ops/follow'
import { exchangeName, regionName, registryName } from '../ops/names'
import { readState, type ReadState } from '../ops/read'
import { parseRuns, type Runs } from '../ops/runs'

// The readings of one ticker, on the server.

export const EVERY_STATUS = ['pending_validation', 'rejected', 'active', 'suspended'] as const

// `readAt`: the clock of the server that comes with the entries.
export type RegistryReading = { readAt: string; entries: TickerRequest[]; whole: boolean }

// Every entry of one symbol. The backend searches by prefix, so the others are left out.
export async function readRegistry(symbol: string): Promise<ReadState<RegistryReading>> {
  const before = new Date().toISOString()
  return readState('tickers.requests', { query: { q: symbol, status: [...EVERY_STATUS], limit: 200 } }, payload => {
    const { items, next_cursor, evaluated_at } = parseTickerRequests(payload)
    return { readAt: evaluated_at ?? before, whole: next_cursor === null, entries: items.filter(({ input_symbol, normalized_symbol }) => input_symbol === symbol || normalized_symbol === symbol) }
  })
}

/** The state of each entry of the symbol. Null when one could be in the part that was not read. */
export function registryTexts({ entries, whole }: RegistryReading): string[] | null {
  if (!entries.length && !whole) return null
  return entries.map(entry => {
    const state = registryName(entry.status) ?? 'Not known'
    return entries.length === 1 ? state : [state, regionName(entry.region)?.text ?? 'region not recorded', exchangeName({ mic: entry.exchange_mic, exchange: entry.exchange })?.text ?? 'exchange not recorded'].join(', ')
  })
}

// GET /v1/admin/entities/resolve. Null: the ticker has no entity.
export function parseEntityId(payload: unknown): string | null {
  const answer = row(payload)
  if (!flag(answer.available)) throw new UnavailableAnswer('The entities could not be read.')
  if (!flag(answer.resolved)) return null
  return absent(text)(row(answer.entity).entityId)
}

export type FollowReading = { runs: ReadState<Runs>; entry: TickerRequest | null | undefined; entryReadAt: string; registry: ReadState<unknown>['state'] }

// The runs first and the registry after them: an entry read before the end of a run is not its
// result.
export async function readFollowed(registryKey: string): Promise<FollowReading> {
  const runs = await readState('prefect.overview', {}, parseRuns)
  const entryReadAt = new Date().toISOString()
  const reading = await readRegistry(registryKey.split('|')[0])
  if (reading.state !== 'ok') return { runs, entry: undefined, entryReadAt, registry: reading.state }
  const { entries, whole, readAt } = reading.data
  return { runs, entry: registryEntry({ state: 'ok', data: { items: entries, next_cursor: whole ? null : 'more' } }, registryKey), entryReadAt: readAt, registry: 'ok' }
}
