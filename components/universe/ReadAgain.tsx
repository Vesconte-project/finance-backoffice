'use client'

import { useEffect, useRef, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'

type ReadAgainProps = {
  label?: string
  /** Seconds of a real wait. The page is read again once by itself when they end. */
  wait?: number
}

/** Asks the server for this page again. */
export default function ReadAgain({ label = 'Try again', wait }: ReadAgainProps) {
  const router = useRouter()
  const [reading, start] = useTransition()
  const waited = useRef(false)
  useEffect(() => {
    if (wait === undefined || waited.current) return
    const timer = setTimeout(() => {
      waited.current = true
      start(() => router.refresh())
    }, wait * 1000)
    return () => clearTimeout(timer)
  }, [router, wait])
  return <Button pending={reading} pendingLabel="Reading" onClick={() => start(() => router.refresh())}>{label}</Button>
}
