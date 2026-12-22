export const OFFSET_PARAM = 'offset'
export const CURSOR_PARAM = 'cursor'

export type OffsetPage = {
  /** `1–25`, or null when the page has no rows. */
  range: string | null
  page: number
  /** Null when the total was not read. */
  pages: number | null
  previous: number | null
  next: number | null
  /** The total is not known and the page came full. */
  mayHaveMore: boolean
  /** An old link, or a list that got shorter. `previous` is then the last page. */
  pastEnd: boolean
}

/** Where a page sits in a list read by offset. A total that contradicts the page counts as not known. */
export function offsetPage({ offset, limit, count, total }: { offset: number; limit: number; count: number; total: number | null }): OffsetPage {
  const known = total !== null && Number.isFinite(total) && total >= (count > 0 ? offset + count : 0) ? total : null
  const mayHaveMore = known === null && count >= limit
  const pastEnd = known !== null && offset > 0 && offset >= known
  return {
    range: count > 0 ? `${offset + 1}–${offset + count}` : null,
    page: Math.floor(offset / limit) + 1,
    pages: known === null ? null : Math.max(1, Math.ceil(known / limit)),
    previous: pastEnd ? Math.max(0, Math.floor((known - 1) / limit) * limit) : offset > 0 ? Math.max(0, offset - limit) : null,
    next: (known === null ? mayHaveMore : offset + limit < known) ? offset + limit : null,
    mayHaveMore,
    pastEnd,
  }
}

/** The offset asked for in the URL. Anything but a whole positive number is the first page. */
export function readOffset(value: string | readonly string[] | null | undefined): number {
  const text = typeof value === 'string' ? value : value?.[0]
  return text !== undefined && /^\d{1,9}$/.test(text) ? Number(text) : 0
}

/**
 * The backend only pages forward, so the URL keeps every cursor used so far, in order:
 * `?cursor=a&cursor=b` is the third page. The last one is the page to read.
 */
export function readCursor(value: string | readonly string[] | null | undefined): string | null {
  const last = typeof value === 'string' ? value : value?.at(-1)
  return last || null
}
