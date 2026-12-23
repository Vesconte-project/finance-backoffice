'use client'

import { startTransition, useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { onNavigationStart } from './navigation-start'
import { changedSearch, type ParamChanges } from './url'

/**
 * `browser`: the page already has every row, so only the address changes. `server`: the
 * page is read again with the new address.
 */
export type ListMode = 'browser' | 'server'

/** What the controls show before the address has it. `server`: the list is read again for it. `sent`: the server is reading it. */
type Ahead = Record<string, { value: ParamChanges[string]; server: boolean; sent: boolean }>

export type ChangeOptions = {
  mode: ListMode
  /** `push` adds a step to Back. */
  history?: 'replace' | 'push'
  /** Milliseconds to wait for the next change: typing, or an arrow key held down. */
  wait?: number
  /** Shows the top of the page once it is read, as a link does. */
  top?: boolean
}

export type UrlParams = {
  /** With the changes on their way: what the controls show. The first value of a list. */
  get: (name: string) => string | null
  /** The address alone: what the rows on screen were read with. */
  written: (name: string) => string | null
  change: (changes: ParamChanges, options: ChangeOptions) => void
  /** Writes what is waiting now, unless another navigation is on its way. Call it before leaving the page. */
  flush: () => void
  /** The server is reading the list again. */
  pending: boolean
  /** A change that the server has to read is waiting or being read. */
  changing: boolean
}

type Batch = { changes: ParamChanges; server: boolean; push: boolean; top: boolean }

type Queue = {
  next: Batch | null
  /** Asked of the router and not in the address yet. The next address has to repeat them. */
  sent: Batch | null
  timer?: ReturnType<typeof setTimeout>
  /** The router call in progress is ours. */
  writing: boolean
  /** Navigations this hook did not ask for, such as links: the last that started and the last that arrived. */
  started: number
  arrived: number
}

const merge = (first: Batch | null, second: Batch): Batch => (first === null ? second : {
  changes: { ...first.changes, ...second.changes },
  server: first.server || second.server,
  push: first.push || second.push,
  top: first.top || second.top,
})

const listOf = (value: ParamChanges[string]) => (value === null ? [] : typeof value === 'string' ? [value] : value)

function hasValue(search: URLSearchParams, name: string, value: ParamChanges[string]) {
  const wanted = listOf(value)
  const found = search.getAll(name)
  return found.length === wanted.length && found.every((item, index) => item === wanted[index])
}

/**
 * The query string as state. A change shows at once and reaches the address right after,
 * together with the others made meanwhile. The address wins once it has them, or once the
 * server has answered without them. While a link is being followed nothing is written,
 * because that would cancel it: the changes wait, and leave with the page.
 */
export function useUrlParams(): UrlParams {
  const router = useRouter()
  const search = useSearchParams()
  const [pending, startReading] = useTransition()
  const [wasPending, setWasPending] = useState(false)
  const [ahead, setAhead] = useState<Ahead>({})
  const [arrived, setArrived] = useState(0)
  const queue = useRef<Queue>({ next: null, sent: null, writing: false, started: 0, arrived: 0 })

  if (pending !== wasPending) setWasPending(pending)
  const ended = wasPending && !pending
  const left = Object.entries(ahead).filter(([name, { value, sent }]) => !hasValue(search, name, value) && !(ended && sent))
  if (left.length !== Object.keys(ahead).length) setAhead(Object.fromEntries(left))

  const flush = useCallback(() => {
    const waiting = queue.current
    clearTimeout(waiting.timer)
    if (waiting.next === null || waiting.started !== waiting.arrived) return
    // The History API would cancel a navigation on its way, so the router takes this one too.
    const batch = merge(waiting.sent, waiting.next)
    waiting.next = null
    const { pathname, search: written, hash } = window.location
    const href = `${pathname}${changedSearch(written, batch.changes)}${hash}`
    if (!batch.server) {
      window.history[batch.push ? 'pushState' : 'replaceState'](null, '', href)
      return
    }
    waiting.sent = batch
    setAhead(current => Object.fromEntries(Object.entries(current).map(([name, item]) => [name, name in batch.changes ? { ...item, sent: true } : item])))
    waiting.writing = true
    startReading(() => router[batch.push ? 'push' : 'replace'](href, { scroll: batch.top }))
    waiting.writing = false
  }, [router])

  const change = useCallback((changes: ParamChanges, { mode, history = 'replace', wait = 0, top = false }: ChangeOptions) => {
    const waiting = queue.current
    const server = mode === 'server'
    clearTimeout(waiting.timer)
    waiting.next = merge(waiting.next, { changes, server, push: history === 'push', top })
    setAhead(current => ({ ...current, ...Object.fromEntries(Object.entries(changes).map(([name, value]) => [name, { value, server, sent: false }])) }))
    if (wait > 0) waiting.timer = setTimeout(flush, wait)
    else flush()
  }, [flush])

  useEffect(() => {
    if (!pending) queue.current.sent = null
  }, [pending])

  useEffect(() => onNavigationStart(() => {
    if (queue.current.writing) return
    const trip = ++queue.current.started
    // In the event of the navigation, so React shows both at the same time: this is how its end is known.
    startTransition(() => setArrived(trip))
  }), [])

  // Only a link to this same page gets here. After any other, the list is gone.
  useEffect(() => {
    queue.current.arrived = arrived
    flush()
  }, [arrived, flush])

  useEffect(() => {
    const waiting = queue.current
    // A write after the click would cancel the navigation of the link.
    const beforeLink = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href]')) flush()
    }
    document.addEventListener('click', beforeLink, true)
    return () => {
      document.removeEventListener('click', beforeLink, true)
      clearTimeout(waiting.timer)
    }
  }, [flush])

  return useMemo(() => ({
    get: name => (name in ahead ? listOf(ahead[name].value)[0] ?? null : search.get(name)),
    written: name => search.get(name),
    change,
    flush,
    pending,
    changing: pending || Object.values(ahead).some(({ server }) => server),
  }), [ahead, change, flush, pending, search])
}
