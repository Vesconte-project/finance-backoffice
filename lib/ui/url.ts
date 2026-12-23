/** Changes to a query string. `null` removes a parameter, a list writes it once per value. */
export type ParamChanges = Record<string, string | readonly string[] | null>

/** The query string after the changes, with its `?`, or empty. */
export function changedSearch(search: string | URLSearchParams, changes: ParamChanges): string {
  const params = new URLSearchParams(search)
  for (const [name, value] of Object.entries(changes)) {
    params.delete(name)
    for (const item of value === null ? [] : typeof value === 'string' ? [value] : value) params.append(name, item)
  }
  const text = params.toString()
  return text === '' ? '' : `?${text}`
}
