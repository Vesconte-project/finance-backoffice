// Search keys of the entity drill-down. `param` is the query parameter the
// backend reads; it ignores any other name and answers with unfiltered rows.
export const ENTITY_QUERY_KEYS = [
  { param: 'symbol', label: 'symbol' },
  { param: 'entityId', label: 'entity' },
  { param: 'lei', label: 'LEI' },
  { param: 'q', label: 'q' },
] as const

export type EntityQueryParam = typeof ENTITY_QUERY_KEYS[number]['param']
