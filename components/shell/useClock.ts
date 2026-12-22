import { useEffect, useState } from 'react'

const MINUTE_MS = 60_000

/**
 * The server's time, kept moving. The computer only measures how long ago the page came,
 * so a wrong clock on it does not show.
 */
export function useClock(serverNow: string): string {
  const [clock, setClock] = useState({ from: serverNow, now: serverNow })
  useEffect(() => {
    const start = Date.parse(serverNow)
    if (Number.isNaN(start)) return
    const arrived = Date.now()
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      clearTimeout(timer)
      const now = start + Math.max(0, Date.now() - arrived)
      setClock({ from: serverNow, now: new Date(now).toISOString() })
      timer = setTimeout(tick, MINUTE_MS - (now % MINUTE_MS))
    }
    timer = setTimeout(tick, MINUTE_MS - (start % MINUTE_MS))
    // Timers stop in a hidden tab.
    const onVisible = () => { if (document.visibilityState === 'visible') tick() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [serverNow])
  return clock.from === serverNow ? clock.now : serverNow
}
