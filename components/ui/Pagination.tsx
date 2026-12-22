'use client'

import { useContext, useEffect, useRef, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { CURSOR_PARAM, OFFSET_PARAM, offsetPage } from '@/lib/ui/pagination'
import { changedSearch, type ParamChanges } from '@/lib/ui/url'
import Icon, { type IconName } from './Icon'
import { ListStepsContext } from './panel-context'
import VisuallyHidden from './VisuallyHidden'
import styles from './Pagination.module.css'

type PaginationProps = {
  /** One short sentence about the whole list, up to 10 words. */
  note?: ReactNode
} & (
  | { mode: 'offset'; offset: number; limit: number; /** Rows on this page. */ count: number; /** Null when it was not read. */ total: number | null }
  | {
    mode: 'cursor'
    /** The cursor of the page after this one. Null on the last page. */
    nextCursor: string | null
    /**
     * Values that must not change between pages, such as the end of the period. They leave with
     * the last cursor, and with the cursors when a filter of the ListPage changes.
     */
    pinned?: Record<string, string>
  }
  /** A route without pages that stops at a limit. */
  | { mode: 'cut'; count: number; limit: number }
)

type StepProps = { changes: ParamChanges | null; icon: IconName; label: string; words?: boolean; rel: 'prev' | 'next' }

function Step({ changes, icon, label, words, rel }: StepProps) {
  const pathname = usePathname()
  const search = useSearchParams()
  const list = useContext(ListStepsContext)
  const mark = <Icon name={icon} size={words ? 14 : 16} />
  const content = words ? (rel === 'prev' ? <>{mark}{label}</> : <>{label}{mark}</>) : <>{mark}<VisuallyHidden>{label}</VisuallyHidden></>
  const shape = { className: styles.step, 'data-words': words || undefined, 'data-rel': rel }
  if (changes === null) return <button type="button" disabled {...shape}>{content}</button>
  // The open detail belongs to the page being left.
  const all = { selected: null, ...changes }
  return (
    // Without prefetch: reading a page costs the backend a request.
    <Link
      href={`${pathname}${changedSearch(search.toString(), all)}`}
      rel={rel}
      prefetch={false}
      // A step taken before a filter arrives would drop the filter. Still a link, so it keeps the focus.
      aria-disabled={list?.changing || undefined}
      onClick={event => { if (list?.changing) event.preventDefault() }}
      // Not called for a new tab, which follows the address.
      onNavigate={event => {
        if (!list) return
        event.preventDefault()
        list.go(all)
      }}
      {...shape}
    >
      {content}
    </Link>
  )
}

/** A step that is no longer possible takes the focus with it. The bar keeps it, so the next Tab goes on from here. */
function useKeptFocus() {
  const bar = useRef<HTMLElement>(null)
  const inside = useRef(false)
  useEffect(() => {
    if (inside.current && document.activeElement === document.body) bar.current?.focus({ preventScroll: true })
  })
  return {
    ref: bar,
    tabIndex: -1,
    onFocus: () => { inside.current = true },
    onBlur: () => { inside.current = false },
  }
}

const NO_PINS: Record<string, string> = {}

/** Pages in the URL, for a list read on the server. No infinite scroll. */
export default function Pagination(props: PaginationProps) {
  const search = useSearchParams()
  const pin = useContext(ListStepsContext)?.pin
  const focus = useKeptFocus()
  const note = props.note ? <span className={styles.note}>{props.note}</span> : null
  const used = search.getAll(CURSOR_PARAM)
  const pins = (props.mode === 'cursor' && props.pinned) || NO_PINS
  // Without a cursor they are not ours: the same parameter may be a filter of the page.
  const pinnedNames = used.length > 0 ? Object.keys(pins).join(' ') : ''
  useEffect(() => (pinnedNames ? pin?.(pinnedNames.split(' ')) : undefined), [pin, pinnedNames])

  if (props.mode === 'cut') {
    return (
      <div className={styles.bar}>
        <span><b className={styles.range}>{props.count}</b> read</span>
        {props.count >= props.limit ? <span>More may exist</span> : null}
        {note}
      </div>
    )
  }

  if (props.mode === 'cursor') {
    const unpinned = Object.fromEntries(Object.keys(pins).map(name => [name, null]))
    const newer = used.length === 0 ? null : { [CURSOR_PARAM]: used.slice(0, -1), ...(used.length === 1 ? unpinned : pins) }
    const older = props.nextCursor === null ? null : { [CURSOR_PARAM]: [...used, props.nextCursor], ...pins }
    return (
      <nav aria-label="Pages" className={styles.bar} {...focus}>
        {note}
        <span className={styles.steps}>
          <Step changes={newer} icon="chevron-left" label="Newer" words rel="prev" />
          <Step changes={older} icon="chevron-right" label="Older" words rel="next" />
        </span>
      </nav>
    )
  }

  const { range, page, pages, previous, next, mayHaveMore, pastEnd } = offsetPage(props)
  const at = (offset: number | null) => (offset === null ? null : { [OFFSET_PARAM]: offset === 0 ? null : String(offset) })
  if (pastEnd) {
    return (
      <nav aria-label="Pages" className={styles.bar} {...focus}>
        <span>{props.total === 0 ? 'No rows' : `Past the end of ${props.total}`}</span>
        {note}
        <span className={styles.steps}><Step changes={at(previous)} icon="chevron-left" label={props.total === 0 ? 'First page' : 'Last page'} words rel="prev" /></span>
      </nav>
    )
  }
  return (
    <nav aria-label="Pages" className={styles.bar} {...focus}>
      <span>
        {range ? <b className={styles.range}>{range}</b> : 'No rows on this page'}
        {pages === null ? ', total not known' : range ? ` of ${props.total}` : null}
      </span>
      {mayHaveMore ? <span>More may exist</span> : null}
      {note}
      <span className={styles.steps}>
        <span className={styles.page}>{pages === null ? `Page ${page}` : `Page ${page} of ${pages}`}</span>
        <Step changes={at(previous)} icon="chevron-left" label="Previous page" rel="prev" />
        <Step changes={at(next)} icon="chevron-right" label="Next page" rel="next" />
      </span>
    </nav>
  )
}
