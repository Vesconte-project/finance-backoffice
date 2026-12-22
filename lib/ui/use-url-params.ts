'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { changedSearch } from './url'

/**
 * `browser`: the page already has every row, so only the address changes. `server`: the
 * page is read again with the new address.
 */
export type ListMode = 'browser' | 'server'

type Changes = Record<string, string | null>

/** What the controls show before the address has it. `server`: the list is read again for it. `sent`: the server is reading it. */
type Ahead = Record<string, { value: string | null; server: boolean; sent: boolean }>

export type ChangeOptions = {
  mode: ListMode
  /** `push` adds a step to Back. */
  history?: 'replace' | 'push'
  /** Milliseconds to wait for the next change: typing, or an arrow key held down. */
  wait?: number
}

export type UrlParams = {
  /** With the changes on their way: what the controls show. */
  get: (name: string) => string | null
  /** The address alone: what the rows on screen were read with. */
  written: (name: string) => string | null
  change: (changes: Changes, options: ChangeOptions) => void
  /** Writes what is waiting now. Call it before leaving the page. */
  flush: () => void
  /** The server is reading the list again. */
  pending: boolean
  /** A change that the server has to read is waiting or being read. */
  changing: boolean
}

type Queue = {
  changes: Changes
  server: boolean
  /** Asked of the router and not in the address yet. The next address has to repeat them. */
  sent: Changes
  write?: () => void
  timer?: ReturnType<typeof setTimeout>
}

/**
 * The query string as state. A change shows at once and reaches the address right after,
 * together with the others made meanwhile. The address wins once it has them, or once the
 * server has answered without them.
 */
export function useUrlParams(): UrlParams {
  const router = useRouter()
  const search = useSearchParams()
  const [pending, startTransition] = useTransition()
  const [wasPending, setWasPending] = useState(false)
  const [ahead, setAhead] = useState<Ahead>({})
  const queue = useRef<Queue>({ changes: {}, server: false, sent: {} })

  if (pending !== wasPending) setWasPending(pending)
  const ended = wasPending && !pending
  const left = Object.entries(ahead).filter(([name, { value, sent }]) => search.get(name) !== value && !(ended && sent))
  if (left.length !== Object.keys(ahead).length) setAhead(Object.fromEntries(left))

  const flush = useCallback(() => {
    clearTimeout(queue.current.timer)
    queue.current.write?.()
  }, [])

  const change = useCallback((changes: Changes, { mode, history = 'replace', wait = 0 }: ChangeOptions) => {
    const waiting = queue.current
    clearTimeout(waiting.timer)
    waiting.changes = { ...waiting.changes, ...changes }
    waiting.server ||= mode === 'server'
    setAhead(current => ({ ...current, ...Object.fromEntries(Object.entries(changes).map(([name, value]) => [name, { value, server: mode === 'server', sent: false }])) }))
    waiting.write = () => {
      const { pathname, search: written, hash } = window.location
      const next = { ...waiting.sent, ...waiting.changes }
      const href = `${pathname}${changedSearch(written, next)}${hash}`
      // The History API would cancel a navigation on its way, so the router takes this one too.
      const server = waiting.server || Object.keys(waiting.sent).length > 0
      waiting.changes = {}
      waiting.server = false
      waiting.write = undefined
      if (!server) {
        window.history[history === 'push' ? 'pushState' : 'replaceState'](null, '', href)
        return
      }
      waiting.sent = next
      setAhead(current => Object.fromEntries(Object.entries(current).map(([name, item]) => [name, name in next ? { ...item, sent: true } : item])))
      startTransition(() => router[history](href, { scroll: false }))
    }
    if (wait > 0) waiting.timer = setTimeout(flush, wait)
    else flush()
  }, [flush, router])

  useEffect(() => {
    if (!pending) queue.current.sent = {}
  }, [pending])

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
    get: name => (name in ahead ? ahead[name].value : search.get(name)),
    written: name => search.get(name),
    change,
    flush,
    pending,
    changing: pending || Object.values(ahead).some(({ server }) => server),
  }), [ahead, change, flush, pending, search])
}
