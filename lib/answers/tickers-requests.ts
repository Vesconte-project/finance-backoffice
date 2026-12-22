import { code, flag, identifier, instant, list, nullable, optional, row, text, type Reader } from './shape'

// GET /v1/admin/tickers/requests.

// Why a ticker is where it is. The backend column is free text, so a reason that is not
// one of its codes is dropped here and only said not to be recognised.
export type Reason = { state: 'known'; code: string } | { state: 'not_recorded' } | { state: 'not_recognised' }

export type TickerRequest = {
  registry_key: string; input_symbol: string; normalized_symbol: string | null
  exchange: string | null; exchange_mic: string | null; currency: string | null; region: string; instrument_type: string
  status: string; validation_status: string; promotion_status: string
  validation_reason: Reason
  last_validated_at: string | null; updated_at: string
  // Only a suspended ticker has these.
  suspension_reason: Reason; suspended_at: string | null; review_by: string | null
  validation_flow_run_id: string | null; backfill_flow_run_id: string | null; onboarding_flow_run_id: string | null
  // Undefined on a backend that does not send it yet (C2). Null when it is not suspended.
  review_overdue?: boolean | null
}
export type TickerRequests = { items: TickerRequest[]; next_cursor: string | null; evaluated_at?: string }

export function parseTickerRequests(payload: unknown): TickerRequests {
  const page = row(payload)
  return { items: list(readRequest)(page.items), next_cursor: nullable(text)(page.next_cursor), evaluated_at: optional(instant)(page.evaluated_at) }
}

const readRequest: Reader<TickerRequest> = value => {
  const item = row(value)
  return {
    registry_key: text(item.registry_key), input_symbol: text(item.input_symbol), normalized_symbol: words(item.normalized_symbol),
    exchange: words(item.exchange), exchange_mic: words(item.exchange_mic), currency: words(item.currency), region: code(item.region), instrument_type: code(item.instrument_type),
    status: code(item.status), validation_status: code(item.validation_status), promotion_status: code(item.promotion_status),
    validation_reason: reason(item.validation_reason, validationCode),
    last_validated_at: nullable(instant)(item.last_validated_at), updated_at: instant(item.updated_at),
    suspension_reason: reason(item.suspension_reason, value => SUSPENSIONS.find(known => known === value) ?? null),
    suspended_at: nullable(instant)(item.suspended_at), review_by: nullable(instant)(item.review_by),
    validation_flow_run_id: nullable(identifier)(item.validation_flow_run_id), backfill_flow_run_id: nullable(identifier)(item.backfill_flow_run_id),
    onboarding_flow_run_id: nullable(identifier)(item.onboarding_flow_run_id),
    review_overdue: optional(nullable(flag))(item.review_overdue),
  }
}

// The registry stores an empty text where it knows nothing.
const words: Reader<string | null> = value => value === '' ? null : nullable(text)(value)

function reason(value: unknown, known: (value: string) => string | null): Reason {
  const stored = nullable((given: unknown) => typeof given === 'string' ? given.trim() : text(given))(value)
  if (!stored) return { state: 'not_recorded' }
  const found = known(stored)
  return found ? { state: 'known', code: found } : { state: 'not_recognised' }
}

const SUSPENSIONS = ['provider_unavailable', 'identity_migration_pending', 'invalid_source_data']
const FIXED = ['pending_validation', 'all_domains_supported', 'market_supported', 'market_supported_index_proxy', 'validation_completed_without_registry_update', 'removed_by_request',
  'operator_removed_before_daily_build', 'invalid_placeholder', 'no_materialized_data/provider_failed', 'superseded']
const FLOW = /^(?:validation|backfill)_flow_state_(?:crashed|failed|cancelled|cancelling|running|pending|scheduled|late|paused|suspended|awaitingretry|retrying|timedout)$/
// One failed check. After an error comes the text of an exception, which can have commas,
// so nothing after it is read.
const PART = /(market_required_failed|market_failed|fundamentals|earnings):(?:(market_daily_empty|latest_quotes_empty|latest_quotes_payload_empty|fundamentals_empty|earnings_empty)(?=,|$)|((?:market_daily|latest_quotes|fundamentals|earnings)_error)(?::|$)|(latest_quotes_publish_unsafe)(?:_missing_|$))/y

export function validationCode(value: string): string | null {
  if (FIXED.includes(value) || FLOW.test(value)) return value
  // The symbol after it is dropped.
  if (value.startsWith('superseded_by:')) return 'superseded'
  const parts: string[] = []
  for (let position = 0; ;) {
    PART.lastIndex = position
    const match = PART.exec(value)
    if (!match) return null
    parts.push(`${match[1]}:${match[2] ?? match[3] ?? match[4]}`)
    if (!match[2] || PART.lastIndex === value.length) return parts.join(',')
    position = PART.lastIndex + 1
  }
}
