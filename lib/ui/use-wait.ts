'use client'

import { useEffect, useState } from 'react'

/** Whether a wait is still going. `since`: the answer that asked for it. Another answer starts another wait, also with the same seconds. */
export function useWait(seconds: number, since: object | null): boolean {
  const [ended, setEnded] = useState<object | null>(null)
  useEffect(() => {
    if (seconds <= 0) return
    const timer = setTimeout(() => setEnded(since), seconds * 1000)
    return () => clearTimeout(timer)
  }, [seconds, since])
  return seconds > 0 && ended !== since
}
