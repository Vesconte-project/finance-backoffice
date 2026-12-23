'use client'

import { useCallback, useEffect, useRef, useTransition } from 'react'
import { useRouter } from 'next/navigation'

/**
 * Asks the server for this page again, and says while it is read. A row that opens meanwhile
 * writes the address, and the router then drops the answer on its way without a word: it is
 * asked for again, with the new address.
 */
export function useReadPage(): [reading: boolean, read: () => void] {
  const router = useRouter()
  const [reading, start] = useTransition()
  const askedWith = useRef('')
  const read = useCallback(() => {
    askedWith.current = window.location.search
    start(() => router.refresh())
  }, [router])
  useEffect(() => {
    if (!reading) return
    // The hooks of the router do not have the new address until the page is read.
    const timer = setInterval(() => { if (askedWith.current !== window.location.search) read() }, 300)
    return () => clearInterval(timer)
  }, [read, reading])
  return [reading, read]
}
