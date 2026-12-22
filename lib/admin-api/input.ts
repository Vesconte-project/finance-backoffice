// Validators of the closed operation table. They are pure, so the browser, the
// server and the contract check read the same rules. A message names the rule,
// never the value it refused.

export class AdminInputError extends Error {}

// One path or query parameter: text in, normalized text out.
export type Param<R extends boolean = boolean> = { required: R; parse: (value: string) => string }

// One field of a JSON body.
export type Field<T = unknown, R extends boolean = boolean> = { required: R; parse: (value: unknown) => T }
export type Shape = Record<string, Field>
export type BodyOf<S extends Shape> =
  { [K in keyof S as S[K] extends Field<unknown, true> ? K : never]: S[K] extends Field<infer T> ? T : never } &
  { [K in keyof S as S[K] extends Field<unknown, true> ? never : K]?: (S[K] extends Field<infer T> ? T : never) | null }

const param = (parse: (value: string) => string): Param<false> => ({ required: false, parse })
const matching = (pattern: RegExp, message: string, normalize = (value: string) => value.trim()) => param(value => {
  const normalized = normalize(value)
  if (!pattern.test(normalized)) throw new AdminInputError(message)
  return normalized
})

// The first character is always a letter or a digit (or the ^ of an index), so no
// path parameter can be a dot segment, and none can hold a separator.
export const symbol = matching(/^[A-Z0-9^][A-Z0-9.\-^=_]{0,31}$/, 'must be a ticker symbol.', value => value.trim().toUpperCase())
// The narrower form the ticker registry accepts.
export const registryTicker = matching(/^[A-Z0-9][A-Z0-9.-]{0,15}$/, 'must be a ticker symbol.', value => value.trim().toUpperCase())
export const identifier = matching(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/, 'must be an identifier.')
export const region = matching(/^[a-z][a-z0-9_-]{0,31}$/, 'must be a region code.', value => value.trim().toLowerCase() || 'us')
export const exchange = matching(/^[A-Z0-9][A-Z0-9 ._-]{0,31}$/, 'must be an exchange code.', value => value.trim().toUpperCase())
export const date = matching(/^\d{4}-\d{2}-\d{2}$/, 'must be a date as YYYY-MM-DD.')
export const flag = matching(/^(?:true|false)$/, 'must be true or false.')

export const text = (maximum = 200) => param(value => {
  const normalized = value.trim()
  if (!normalized || normalized.length > maximum || /\p{Cc}/u.test(normalized)) throw new AdminInputError(`must be one line of 1 to ${maximum} characters.`)
  return normalized
})
// What a person writes in a text area: line breaks and tabs are normal, and the
// value goes on exactly as written.
export const prose = (maximum: number) => param(value => {
  if (!value.trim() || value.length > maximum || /[^\P{Cc}\n\r\t]/u.test(value)) throw new AdminInputError(`must be text of 1 to ${maximum} characters, without control characters.`)
  return value
})
export const integer = (minimum: number, maximum: number) => param(value => {
  const number = /^\d{1,9}$/.test(value) ? Number(value) : NaN
  if (!(number >= minimum && number <= maximum)) throw new AdminInputError(`must be a whole number from ${minimum} to ${maximum}.`)
  return String(number)
})
export const oneOf = (...values: string[]) => param(value => {
  if (!values.includes(value)) throw new AdminInputError(`must be one of: ${values.join(', ')}.`)
  return value
})

export function required<T>(rule: Field<T>): Field<T, true>
export function required(rule: Param): Param<true>
export function required(rule: Param | Field) { return { ...rule, required: true } }

const field = <T>(parse: (value: unknown) => T): Field<T, false> => ({ required: false, parse })

export const string = (rule: Param) => field(value => {
  if (typeof value !== 'string') throw new AdminInputError('must be text.')
  return rule.parse(value)
})
export const choice = <const V extends string>(...values: V[]) => field(value => {
  if (!values.some(allowed => allowed === value)) throw new AdminInputError(`must be one of: ${values.join(', ')}.`)
  return value as V
})
export const boolean = field(value => {
  if (typeof value !== 'boolean') throw new AdminInputError('must be true or false.')
  return value
})
export const number = (minimum: number, maximum: number) => field(value => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum || value > maximum)
    throw new AdminInputError(`must be a whole number from ${minimum} to ${maximum}.`)
  return value
})
// Repeated items are sent once.
export const list = (rule: Param, maximum: number) => field(value => {
  if (!Array.isArray(value)) throw new AdminInputError('must be a list.')
  const items = [...new Set(value.map(item => string(rule).parse(item)))]
  if (!items.length || items.length > maximum) throw new AdminInputError(`must have 1 to ${maximum} items.`)
  return items
})
export const object = <S extends Shape>(shape: S, check?: (value: BodyOf<S>) => void) => field(value => {
  const parsed = parseShape(shape, value)
  check?.(parsed)
  return parsed
})

// An unknown key is refused, not dropped: the operator must never believe that a
// filter or an option was applied when it was not. Null means absent.
export function parseShape<S extends Shape>(shape: S, value: unknown): BodyOf<S> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AdminInputError('The body must be a JSON object.')
  if (Object.keys(value).some(key => !Object.hasOwn(shape, key))) throw new AdminInputError(`The body accepts only: ${Object.keys(shape).join(', ') || 'no fields'}.`)
  const result: Record<string, unknown> = {}
  for (const [key, rule] of Object.entries(shape)) {
    const item = (value as Record<string, unknown>)[key]
    if (item === undefined || item === null) {
      if (rule.required) throw new AdminInputError(`${key} is required.`)
    } else result[key] = named(key, () => rule.parse(item))
  }
  return result as BodyOf<S>
}

export function parseQuery(rules: Record<string, Param>, query: URLSearchParams): URLSearchParams {
  const result = new URLSearchParams()
  for (const key of new Set(query.keys())) {
    if (!Object.hasOwn(rules, key)) throw new AdminInputError(`The query accepts only: ${Object.keys(rules).join(', ') || 'no parameters'}.`)
    const values = query.getAll(key)
    if (values.length > 1) throw new AdminInputError(`${key} was sent more than once.`)
    result.set(key, named(key, () => rules[key].parse(values[0])))
  }
  for (const [key, rule] of Object.entries(rules)) if (rule.required && !result.has(key)) throw new AdminInputError(`${key} is required.`)
  return result
}

export function parseParams(rules: Record<string, Param>, values: string[]): Record<string, string> {
  const names = Object.keys(rules)
  if (values.length !== names.length) throw new AdminInputError('The path does not match the operation.')
  return Object.fromEntries(names.map((name, index) => [name, named(name, () => rules[name].parse(values[index]))]))
}

function named<T>(name: string, read: () => T): T {
  try { return read() } catch (error) {
    if (!(error instanceof AdminInputError)) throw error
    throw new AdminInputError(/^(?:must|was)/.test(error.message) ? `${name} ${error.message}` : error.message)
  }
}
