import type { RowRecord } from '../payload'
import { absent, code, flag, list, row, text, type Reader } from './shape'

// The tickers of GET /v1/instruments/index, which has a row per instrument of any kind. The
// backend leaves out what it does not know: here that is null.

export type IndexedTicker = {
  symbol: string
  // Null also when the backend repeats the symbol for lack of a name.
  name: string | null
  exchange: string | null; exchangeMic: string | null; currency: string | null
  hasSignals: boolean
  // Null is not proof of an active listing: it may also not be registered.
  lifecycle_state: string | null; suspension_reason: string | null
  sibling_symbols: string[]
  legal_name: string | null; entity_id: string | null; lei: string | null
}
export type TickerIndex = { generatedAt: string; version: string; items: IndexedTicker[] }

export function parseTickerIndex(payload: unknown): TickerIndex {
  const index = row(payload)
  return { generatedAt: text(index.generatedAt), version: text(index.version), items: list(row)(index.items).filter(isTicker).map(readTicker) }
}

// The identifier of a ticker is its symbol. Every other kind has a colon in it: `currency:euro`.
const isTicker = (item: RowRecord): boolean => !text(item.id).includes(':')

const readTicker: Reader<IndexedTicker> = value => {
  const item = row(value), symbol = text(item.id), name = absent(text)(item.name)
  return { symbol, name: name === symbol ? null : name, exchange: absent(text)(item.exchange), exchangeMic: absent(text)(item.exchangeMic), currency: absent(text)(item.currency),
    hasSignals: flag(item.hasSignals), lifecycle_state: absent(code)(item.lifecycle_state), suspension_reason: absent(code)(item.suspension_reason),
    sibling_symbols: absent(list(text))(item.sibling_symbols) ?? [], legal_name: absent(text)(item.legal_name), entity_id: absent(text)(item.entity_id), lei: absent(text)(item.lei) }
}
