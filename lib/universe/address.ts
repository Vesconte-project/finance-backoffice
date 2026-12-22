import { changedSearch, type ParamChanges } from '../ui/url'

// The address of a list. What a page does not understand is ignored and leaves the address.

export type Params = Record<string, string | string[] | undefined>
export const first = (value: string | string[] | undefined): string | null => (Array.isArray(value) ? value[0] : value) ?? null

const listOf = (value: string | readonly string[] | null | undefined) => (value === null || value === undefined ? [] : typeof value === 'string' ? [value] : value)
const same = (given: string | string[] | undefined, wanted: ParamChanges[string]) => listOf(given).join('\n') === listOf(wanted).join('\n')

/** Where to go instead, when `given` has something that is not in `wanted`. Null: the address is right. */
export function cleanAddress(path: string, given: Params, wanted: ParamChanges): string | null {
  const names = new Set([...Object.keys(given), ...Object.keys(wanted)])
  // The names are free: `constructor` is not one of the wanted.
  return [...names].every(name => same(given[name], Object.hasOwn(wanted, name) ? wanted[name] : null)) ? null : `${path}${changedSearch('', wanted)}`
}

/** The value as a rule of the operations writes it. Null: the rule refuses it. */
export const kept = (rule: { parse: (value: string) => string }, value: string): string | null => { try { return rule.parse(value) } catch { return null } }
