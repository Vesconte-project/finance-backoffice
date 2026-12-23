'use client'

import { useEffect, useRef } from 'react'
import { useReadPage } from '@/lib/ui/use-read-page'
import { useWait } from '@/lib/ui/use-wait'
import Button, { type ButtonVariant } from './Button'

const NONE: readonly number[] = []

type ReadAgainProps = { /** "Try again" after a failure. */ children?: string; variant?: ButtonVariant; disabled?: boolean; /** The waits of the page, from `waitsOf`. It is off until the longest ends. */ waits?: readonly number[] }

/** Reads the page again from the server. It does nothing while the last reading is still on its way. */
export default function ReadAgain({ children = 'Read again', variant, disabled, waits = NONE }: ReadAgainProps) {
  const [reading, read] = useReadPage()
  const waiting = useWait(Math.max(0, ...waits), waits)
  return <Button variant={variant} disabled={disabled || waiting} pending={reading} pendingLabel="Reading" onClick={read}>{children}</Button>
}

/** The browser half of WaitAndRead. `waits`: the seconds of each reading that has to wait, new in each answer. */
export function ReadOnceAfter({ waits }: { waits: readonly number[] }) {
  const [, read] = useReadPage()
  const done = useRef(false)
  useEffect(() => {
    if (waits.length === 0 || done.current) return
    const timer = setTimeout(() => {
      done.current = true
      read()
    }, Math.max(...waits) * 1000)
    return () => clearTimeout(timer)
  }, [read, waits])
  return null
}
