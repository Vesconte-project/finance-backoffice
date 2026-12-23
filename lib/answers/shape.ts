import { asRecord, type RowRecord } from '../payload'

// The readers of backend answers. Each one takes a value and gives it back typed, or
// throws: a field a page uses and cannot be read makes the whole answer malformed.
// Fields nobody uses are ignored, so the backend can add some.

export class MalformedAnswer extends Error {}
// The backend answered 200 to say that it could not read its source.
export class UnavailableAnswer extends Error {}

export type Reader<T> = (value: unknown) => T

const rule = <T>(accepts: (value: unknown) => boolean): Reader<T> => value => {
  if (!accepts(value)) throw new MalformedAnswer('The answer does not have the expected format.')
  return value as T
}

export const row: Reader<RowRecord> = rule(value => asRecord(value) !== null)
export const text: Reader<string> = rule(value => typeof value === 'string' && value.trim() !== '')
export const flag: Reader<boolean> = rule(value => typeof value === 'boolean')
export const count: Reader<number> = rule(value => Number.isSafeInteger(value) && (value as number) >= 0)
// A share or a change, which can be negative.
export const ratio: Reader<number> = rule(value => typeof value === 'number' && Number.isFinite(value))
export const day: Reader<string> = rule(value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)))
export const instant: Reader<string> = rule(value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(value) && !Number.isNaN(Date.parse(value)))
export const oneOf = <const V extends string>(...values: V[]): Reader<V> => rule(value => values.some(allowed => allowed === value))

const CODE = /^[A-Za-z0-9][A-Za-z0-9_.:+-]{0,127}$/
export const isCode = (value: unknown): value is string => typeof value === 'string' && CODE.test(value)
// A word of a list the backend may extend. A new word goes on as it is, for the page to
// call unknown. What is not one word is text, and does not go on.
export const code: Reader<string> = value => isCode(text(value)) ? value as string : 'unknown'
export const identifier: Reader<string> = rule(isCode)

export const nullable = <T>(read: Reader<T>): Reader<T | null> => value => value === null ? null : read(value)
export const list = <T>(read: Reader<T>): Reader<T[]> => value => rule<unknown[]>(Array.isArray)(value).map(read)

// A field that older backends do not send. Undefined says that; null is an answer.
export const optional = <T>(read: Reader<T>): Reader<T | undefined> => value => value === undefined ? undefined : read(value)

// A backend that omits a null says the same with both.
export const absent = <T>(read: Reader<T>): Reader<T | null> => value => value === undefined || value === null ? null : read(value)

// A link of a run. Any other address, the internal one of Prefect above all, is no link.
export function prefectUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.host === 'prefect.vesconte.com' && !url.username && !url.password ? url.href : null
  } catch { return null }
}
