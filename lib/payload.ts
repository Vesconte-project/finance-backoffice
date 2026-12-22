export type RowRecord = Record<string, unknown>

export function asRecord(value: unknown): RowRecord | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as RowRecord
}

// The text of a table without rows when nothing proves that it is empty.
export const NOT_READ = 'Not read, so this could not be confirmed.'

// How many rows an answer of the shape {available, count, rows} has, or null when it
// did not read them. Only a number, zero included, proves how many there are.
export function readRowCount(payload: unknown): number | null {
  const record = asRecord(payload)
  if (!record || record.available === false || !Array.isArray(record.rows)) return null
  return typeof record.count === 'number' && Number.isFinite(record.count) ? record.count : record.rows.length
}

function unwrapNested(payload: unknown, path: string[]): unknown {
  let current = payload
  for (const segment of path) {
    const record = asRecord(current)
    if (!record) return undefined
    current = record[segment]
  }
  return current
}

export function firstList<T = unknown>(payload: unknown, candidates: Array<string | string[]>): T[] {
  for (const candidate of candidates) {
    const value = Array.isArray(candidate) ? unwrapNested(payload, candidate) : asRecord(payload)?.[candidate]
    if (Array.isArray(value)) return value as T[]
  }
  return Array.isArray(payload) ? payload as T[] : []
}
