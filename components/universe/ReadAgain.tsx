'use client'

import { useEffect, useRef } from 'react'
import Button from '@/components/ui/Button'
import { useReadPage } from './useReadPage'

type ReadAgainProps = {
  label?: string
  /** Seconds of a real wait. The page is read again once by itself when they end. */
  wait?: number
}

/** Asks the server for this page again. */
export default function ReadAgain({ label = 'Try again', wait }: ReadAgainProps) {
  const [reading, read] = useReadPage()
  const waited = useRef(false)
  useEffect(() => {
    if (wait === undefined || waited.current) return
    const timer = setTimeout(() => {
      waited.current = true
      read()
    }, wait * 1000)
    return () => clearTimeout(timer)
  }, [read, wait])
  return <Button pending={reading} pendingLabel="Reading" onClick={read}>{label}</Button>
}
