import { parseTickerRequests, type TickerRequest } from '../answers/tickers-requests'
import { registryEntry } from '../ops/follow'
import { exchangeName, regionName, registryName } from '../ops/names'
import { readState, type ReadState } from '../ops/read'
import { parseRuns, type Runs } from '../ops/runs'
import { EVERY_STATUS } from './requests'

// The readings of one ticker, on the server.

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

// The longest list of one region that is read whole.
const PAGES = 10

/** Every entry of one region, for many tickers at once. The last ones to change come first. */
async function readRegion(region: string, pages: number): Promise<ReadState<RegistryReading>> {
  const entries: TickerRequest[] = []
  let readAt: string | null = null, cursor: string | null = null
  for (let page = 0; page < pages; page++) {
    const before = new Date().toISOString()
    const reading: ReadState<ReturnType<typeof parseTickerRequests>> = await readState('tickers.requests', { query: { region, status: [...EVERY_STATUS], limit: 200, cursor } }, parseTickerRequests)
    if (reading.state !== 'ok') return reading
    readAt ??= reading.data.evaluated_at ?? before
    entries.push(...reading.data.items)
    cursor = reading.data.next_cursor
    if (cursor === null) break
  }
  return { state: 'ok', data: { readAt: readAt ?? new Date().toISOString(), entries, whole: cursor === null } }
}

const entryOf = ({ entries, whole }: RegistryReading, registryKey: string) => registryEntry({ state: 'ok', data: { items: entries, next_cursor: whole ? null : 'more' } }, registryKey)
const readEntries = (keys: readonly string[], pages: number) => keys.length === 1 ? readRegistry(keys[0].split('|')[0]) : readRegion(keys[0].split('|')[1], pages)

export type CheckedEntry = { registryKey: string; status: string; updatedAt: string }
/** `permission`: the one that is missing, when that is why. */
export type RegistryCheck = { keys: string[] } & ({ read: true; readAt: string; entries: CheckedEntry[] } | { read: false; permission: string | null })

// Without an entry for that exchange, the backend answers with the one of another exchange of
// the region.
function otherListing({ entries }: RegistryReading, registryKey: string): TickerRequest | null {
  const [ticker, region] = registryKey.split('|'), listed = entries.filter(entry => entry.input_symbol === ticker && entry.region === region)
  return ['active', 'suspended', 'pending_validation'].flatMap(status => listed.filter(entry => entry.status === status))[0] ?? listed[0] ?? null
}

/** What the registry has for these keys, right before a request. Unless all of them are certain, it was not read. */
export async function checkRegistry(keys: string[]): Promise<RegistryCheck> {
  const reading = await readEntries(keys, PAGES)
  if (reading.state !== 'ok') return { keys, read: false, permission: reading.state === 'no_permission' ? reading.permissions.join(', ') : null }
  const found = keys.map(key => {
    const entry = entryOf(reading.data, key)
    return entry === null ? otherListing(reading.data, key) : entry
  })
  if (found.includes(undefined)) return { keys, read: false, permission: null }
  return { keys, read: true, readAt: reading.data.readAt, entries: found.flatMap((entry, index) => entry ? [{ registryKey: keys[index], status: entry.status, updatedAt: entry.updated_at }] : []) }
}

/** `entries`: one per key, in their order. */
export type FollowReading = { runs: ReadState<Runs>; entries: (TickerRequest | null | undefined)[]; entryReadAt: string; registry: ReadState<unknown>['state'] }

// The runs first and the registry after them: an entry read before the end of a run is not its
// result.
export async function readFollowed(keys: readonly string[]): Promise<FollowReading> {
  const runs = await readState('prefect.overview', {}, parseRuns)
  const entryReadAt = new Date().toISOString()
  // One page is enough for many tickers, because the changed ones come first.
  const reading = await readEntries(keys, 1)
  if (reading.state !== 'ok') return { runs, entries: keys.map(() => undefined), entryReadAt, registry: reading.state }
  return { runs, entries: keys.map(key => entryOf(reading.data, key)), entryReadAt: reading.data.readAt, registry: 'ok' }
}
