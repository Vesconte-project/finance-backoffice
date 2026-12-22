'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { changedSearch } from '@/lib/ui/url'

/** Long enough for an arrow key to pass over a row without reading it. */
const WAIT_MS = 250

/** In the detail of a row that opened in the browser: asks the server for the page with that row open. */
export default function ReadWhenOpen({ symbol }: { symbol: string }) {
  const { replace } = useRouter()
  useEffect(() => {
    const timer = setTimeout(() => replace(`${window.location.pathname}${changedSearch(window.location.search, { selected: symbol })}`, { scroll: false }), WAIT_MS)
    return () => clearTimeout(timer)
  }, [replace, symbol])
  return null
}
