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

export type ChangeOptions = {
  mode: ListMode
  /** `push` adds a step to Back. */
  history?: 'replace' | 'push'
  /** Milliseconds to wait for the next change: typing, or an arrow key held down. */
  wait?: number
}

export type UrlParams = {
  get: (name: string) => string | null
  change: (changes: Changes, options: ChangeOptions) => void
  /** The server is reading the list again. */
  pending: boolean
}

/**
 * The query string as state. A change shows at once and reaches the address right after,
 * together with the others made meanwhile. The address wins once it has them.
 */
export function useUrlParams(): UrlParams {
  const router = useRouter()
  const search = useSearchParams()
  const [pending, startTransition] = useTransition()
  const [ahead, setAhead] = useState<Changes>({})
  const queue = useRef<{ changes: Changes; server: boolean; timer?: ReturnType<typeof setTimeout> }>({ changes: {}, server: false })

  const left = Object.entries(ahead).filter(([name, value]) => search.get(name) !== value)
  if (left.length !== Object.keys(ahead).length) setAhead(Object.fromEntries(left))

  const change = useCallback((changes: Changes, { mode, history = 'replace', wait = 0 }: ChangeOptions) => {
    const waiting = queue.current
    clearTimeout(waiting.timer)
    waiting.changes = { ...waiting.changes, ...changes }
    waiting.server ||= mode === 'server'
    setAhead(current => ({ ...current, ...changes }))
    const write = () => {
      const { pathname, search: written, hash } = window.location
      const href = `${pathname}${changedSearch(written, waiting.changes)}${hash}`
      const { server } = waiting
      waiting.changes = {}
      waiting.server = false
      if (server) startTransition(() => router[history](href, { scroll: false }))
      else window.history[history === 'push' ? 'pushState' : 'replaceState'](null, '', href)
    }
    if (wait > 0) waiting.timer = setTimeout(write, wait)
    else write()
  }, [router])

  useEffect(() => {
    const waiting = queue.current
    return () => clearTimeout(waiting.timer)
  }, [])

  return useMemo(() => ({
    get: name => (name in ahead ? ahead[name] : search.get(name)),
    change,
    pending,
  }), [ahead, change, pending, search])
}
