'use client'

import { useEffect, useRef, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useWait } from '@/lib/ui/use-wait'
import Button, { type ButtonVariant } from './Button'

const NONE: readonly number[] = []

type ReadAgainProps = { /** "Try again" after a failure. */ children?: string; variant?: ButtonVariant; disabled?: boolean; /** The waits of the page, from `waitsOf`. It is off until the longest ends. */ waits?: readonly number[] }

/** Reads the page again from the server. It does nothing while the last reading is still on its way. */
export default function ReadAgain({ children = 'Read again', variant, disabled, waits = NONE }: ReadAgainProps) {
  const router = useRouter()
  const [reading, startReading] = useTransition()
  const waiting = useWait(Math.max(0, ...waits), waits)
  return <Button variant={variant} disabled={disabled || waiting} pending={reading} pendingLabel="Reading" onClick={() => startReading(() => router.refresh())}>{children}</Button>
}

/** The browser half of WaitAndRead. `waits`: the seconds of each reading that has to wait, new in each answer. */
export function ReadOnceAfter({ waits }: { waits: readonly number[] }) {
  const router = useRouter()
  const done = useRef(false)
  useEffect(() => {
    if (waits.length === 0 || done.current) return
    const timer = setTimeout(() => {
      done.current = true
      router.refresh()
    }, Math.max(...waits) * 1000)
    return () => clearTimeout(timer)
  }, [waits, router])
  return null
}
