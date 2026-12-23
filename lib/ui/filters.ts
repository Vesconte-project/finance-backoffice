/**
 * The filters of a list. The description is plain data, so the page that reads the rows
 * and the toolbar in the browser use the same one. Every value lives in the URL.
 */
export type FilterOption = { value: string; label: string }

export type FilterSpec = {
  search?: { param: string; label: string; placeholder: string }
  /** The first option is the default: it filters nothing and is not written in the URL. */
  selects?: readonly { param: string; label: string; options: readonly FilterOption[] }[]
  /** Off by default. */
  checks?: readonly { param: string; label: string; /** Why it cannot be chosen now, in a few words. */ unavailable?: string }[]
  /** One choice with counts. Null: the count was not read. */
  segments?: { param: string; label: string; options: readonly (FilterOption & { count?: number | null })[] }
}

/** Every value of the list, by parameter. */
export type FilterValues = Record<string, string>

/** What a row offers to the filters: `text` to the search, and one entry per parameter. */
export type RowFacets = { text?: string; values?: Record<string, string | readonly string[]> }

export type ParamReader = { get(name: string): string | null }

/** On, as a checkbox writes it in the URL. */
export const CHECKED = '1'

/** The filters as the controls show them. A value that is not an option is the default. */
export function readFilters(spec: FilterSpec, params: ParamReader): FilterValues {
  const values: FilterValues = {}
  if (spec.search) values[spec.search.param] = (params.get(spec.search.param) ?? '').trim()
  for (const { param, options } of [...(spec.selects ?? []), ...(spec.segments ? [spec.segments] : [])]) {
    const value = params.get(param)
    values[param] = options.some(option => option.value === value) ? value as string : options[0]?.value ?? ''
  }
  for (const { param } of spec.checks ?? []) values[param] = params.get(param) === CHECKED ? CHECKED : ''
  return values
}

function defaults(spec: FilterSpec): FilterValues {
  return readFilters(spec, { get: () => null })
}

/** The parameters that are not at their default. */
export function activeFilters(spec: FilterSpec, values: FilterValues): string[] {
  const initial = defaults(spec)
  return Object.keys(initial).filter(param => values[param] !== initial[param])
}

/** How a value is written in the URL: null when it is the default. */
export function filterParam(spec: FilterSpec, param: string, value: string): string | null {
  return value === (defaults(spec)[param] ?? '') ? null : value
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** For a list that is whole in the browser. A row without a value for an active filter does not match it. */
export function matchesFilters(spec: FilterSpec, values: FilterValues, row: RowFacets): boolean {
  return activeFilters(spec, values).every(param => {
    const wanted = values[param]
    if (param === spec.search?.param) {
      const text = plain(row.text ?? '')
      return plain(wanted).split(/\s+/).every(word => text.includes(word))
    }
    const own = row.values?.[param]
    return typeof own === 'string' ? own === wanted : own?.includes(wanted) ?? false
  })
}
