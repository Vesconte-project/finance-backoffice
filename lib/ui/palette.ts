/** What the search can open. Private resources are not in it: they have no list. */
export const PALETTE_TYPES = ['Page', 'Ticker', 'Pipeline', 'Repair job', 'Run', 'Request', 'Entity', 'Account'] as const

export type PaletteType = (typeof PALETTE_TYPES)[number]

export type PaletteItem = {
  type: PaletteType
  name: string
  /** A symbol, a key or an id, in Mono. */
  identifier?: string
  /** A route of the backoffice. */
  href: string
}

/** All that is kept in the browser. */
export type RecentItem = Pick<PaletteItem, 'type' | 'name' | 'href'>

export const RECENT_KEY = 'vesconte_recent'
export const RECENT_LIMIT = 6
export const RESULT_LIMIT = 50

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** A path of this site. `//host` and `/\host` leave it, and a control character can hide either. */
export function isInternalRoute(href: unknown): href is string {
  return typeof href === 'string' && /^\/(?![/\\])[^\u0000-\u0020\\]*$/.test(href)
}

export function isPaletteItem(value: unknown): value is PaletteItem {
  return isRecord(value)
    && (PALETTE_TYPES as readonly unknown[]).includes(value.type)
    && typeof value.name === 'string' && value.name.trim() !== ''
    && (value.identifier === undefined || typeof value.identifier === 'string')
    && isInternalRoute(value.href)
}

/** The start of an id is enough to recognise it, and its end to tell it apart. Every repair job starts with the same word. */
export function shortId(id: string): string {
  const own = id.replace(/^dataops-(?=[\da-f]{8}-)/i, '')
  return own.length > 16 ? `${own.slice(0, 8)}…${own.slice(-4)}` : own
}

/**
 * Accounts and private resources never reach the browser's storage. The route is checked
 * as well as the type, so a wrong type cannot let one in.
 */
export function mayBeRemembered({ type, href }: Pick<PaletteItem, 'type' | 'href'>): boolean {
  if (type === 'Account' || !isInternalRoute(href)) return false
  let path: string
  try {
    const url = new URL(href, 'https://backoffice.invalid')
    path = decodeURIComponent(url.pathname) + url.search + url.hash
  } catch {
    return false
  }
  if (/^\/customers(?!\/?$|\/usage\/?$)/i.test(path)) return false
  return !/^\/access\/private(?!\/?$)/i.test(path)
}

export function parseRecent(stored: string | null): RecentItem[] {
  let value: unknown
  try { value = JSON.parse(stored ?? '[]') } catch { return [] }
  if (!Array.isArray(value)) return []
  return value.filter(isPaletteItem).filter(mayBeRemembered).slice(0, RECENT_LIMIT).map(({ type, name, href }) => ({ type, name, href }))
}

export function withRecent(items: readonly RecentItem[], { type, name, href }: PaletteItem): RecentItem[] {
  if (!mayBeRemembered({ type, href })) return [...items]
  return [{ type, name, href }, ...items.filter(item => item.href !== href)].slice(0, RECENT_LIMIT)
}

/** Browser only. Storage can be full or blocked: then there is no recent list. */
export function readRecent(): RecentItem[] {
  try { return parseRecent(window.localStorage.getItem(RECENT_KEY)) } catch { return [] }
}

/** Browser only. Also for a page that wants its object in the list. */
export function rememberRecent(item: PaletteItem): void {
  try { window.localStorage.setItem(RECENT_KEY, JSON.stringify(withRecent(readRecent(), item))) } catch { /* see readRecent */ }
}

/** The identifier is not stored, so it is read back from the route. */
export function identifierFromRoute(href: string): string | undefined {
  try {
    const url = new URL(href, 'https://backoffice.invalid')
    const selected = url.searchParams.get('selected')
    if (selected) return shortId(selected)
    const object = /^\/(?:tickers|data\/jobs)\/([^/]+)$/.exec(url.pathname)?.[1]
    return object ? shortId(decodeURIComponent(object)) : undefined
  } catch {
    return undefined
  }
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function rank(item: PaletteItem, query: string): number | null {
  const id = fold(item.identifier ?? '')
  const name = fold(item.name)
  if (id === query) return 0
  if (name === query) return 1
  if (id.startsWith(query)) return 2
  if (name.startsWith(query)) return 3
  if (name.includes(` ${query}`)) return 4
  // Every word somewhere, so "europe prices" also finds "Prices, Europe".
  const text = `${fold(item.type)} ${id} ${name}`
  return query.split(/\s+/).every(word => text.includes(word)) ? 5 : null
}

/** Best matches first; the order of the index decides between equals. */
export function searchPalette(items: readonly PaletteItem[], text: string): { items: PaletteItem[]; total: number } {
  const query = fold(text.trim())
  if (!query) return { items: [], total: 0 }
  const found = items.flatMap(item => {
    const score = rank(item, query)
    return score === null ? [] : [{ item, score }]
  }).sort((a, b) => a.score - b.score)
  return { items: found.slice(0, RESULT_LIMIT).map(({ item }) => item), total: found.length }
}
