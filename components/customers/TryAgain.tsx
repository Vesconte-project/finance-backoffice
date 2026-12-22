'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'
import PromptPanel from '@/components/ui/PromptPanel'

type ReadAgain = {
  /** The clock of the reading that failed. */
  at: string
  /** Seconds the backend asked to wait. */
  wait?: number
  /** Reads again by itself after the wait, once. Never for a reading that is recorded. */
  automatic?: boolean
}

/** `seconds`: null when the backend did not say. */
export const waitText = (seconds: number | null, waiting: boolean): string =>
  !waiting ? 'You can try again' : seconds === null ? 'Wait a minute' : `Wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`

/** The button that reads the page again on the server, and if it still has to wait. */
function useReadAgain({ at, wait = 0, automatic = false }: ReadAgain) {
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

  const waiting = wait > 0 && waited !== at
  return { waiting, button: <Button onClick={read} pending={pending} pendingLabel="Reading" disabled={waiting}>Try again</Button> }
}

export default function TryAgain({ at }: Pick<ReadAgain, 'at'>) {
  return useReadAgain({ at }).button
}

type Limited = Pick<ReadAgain, 'at' | 'automatic'> & { /** Null when the backend did not say. */ seconds: number | null }

/** In the place of what was not read, after too many requests. */
export function WaitPrompt({ at, automatic, seconds, headingLevel }: Limited & { headingLevel?: 1 | 2 }) {
  const { waiting, button } = useReadAgain({ at, automatic, wait: seconds ?? 60 })
  return <PromptPanel tone="warning" icon="wait" label="Too many requests" title={waitText(seconds, waiting)} action={button} headingLevel={headingLevel} />
}

/** The same in one line, for a part of a page. */
export function WaitLine({ at, automatic, seconds, className }: Limited & { className?: string }) {
  const { waiting, button } = useReadAgain({ at, automatic, wait: seconds ?? 60 })
  return <><p className={className}>Too many requests. {waitText(seconds, waiting)}.</p>{button}</>
}
