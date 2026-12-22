'use client'

import { useEffect, useRef, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'

/** Reads the page again from the server. It does nothing while the last reading is still on its way. */
export default function ReadAgain({ children = 'Read again' }: { /** "Try again" after a failure. */ children?: string }) {
  const router = useRouter()
  const [reading, startReading] = useTransition()
  return <Button pending={reading} pendingLabel="Reading" onClick={() => startReading(() => router.refresh())}>{children}</Button>
}

/** After a 429 the page is read again by itself, once in each visit. One per page, whatever the number of blocks. */
export function ReadOnceAfter({ seconds }: { /** Null when nothing asked to wait. */ seconds: number | null }) {
  const router = useRouter()
  const done = useRef(false)
  useEffect(() => {
    if (seconds === null || done.current) return
    const timer = setTimeout(() => {
      done.current = true
      router.refresh()
    }, seconds * 1000)
    return () => clearTimeout(timer)
  }, [seconds, router])
  return null
}
