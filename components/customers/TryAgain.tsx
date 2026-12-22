'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'

type TryAgainProps = {
  /** The clock of the reading that failed. */
  at: string
  /** Seconds the backend asked to wait. */
  wait?: number
  /** Reads again by itself after the wait, once. Never for a reading that is recorded. */
  automatic?: boolean
}

/** Reads the page again on the server. */
export default function TryAgain({ at, wait = 0, automatic = false }: TryAgainProps) {
  const router = useRouter()
  const [pending, startReading] = useTransition()
  const [waited, setWaited] = useState<string | null>(null)
  const repeated = useRef(false)
  const read = useCallback(() => startReading(() => router.refresh()), [router])

  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => {
      setWaited(at)
      if (!automatic || repeated.current) return
      repeated.current = true
      read()
    }, wait * 1000)
    return () => clearTimeout(timer)
  }, [at, automatic, read, wait])

  return <Button onClick={read} pending={pending} pendingLabel="Reading" disabled={wait > 0 && waited !== at}>Try again</Button>
}
