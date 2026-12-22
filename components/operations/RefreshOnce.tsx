'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

// Several blocks of a page can wait at the same time, and one reading serves them all.
let lastRefresh = 0
const SAME_WAIT_MS = 5000

/** After a 429 the page reads again once. If it has to wait again, the person decides. */
export default function RefreshOnce({ seconds }: { seconds: number }) {
  const router = useRouter()
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    const timer = setTimeout(() => {
      done.current = true
      if (Date.now() - lastRefresh < SAME_WAIT_MS) return
      lastRefresh = Date.now()
      router.refresh()
    }, seconds * 1000)
    return () => clearTimeout(timer)
  }, [router, seconds])
  return null
}
