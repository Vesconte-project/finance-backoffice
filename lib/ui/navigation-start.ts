const listeners = new Set<() => void>()

/** Next.js calls it through instrumentation-client.ts, in the same event that starts the navigation. */
export function navigationStarted(): void {
  for (const listener of listeners) listener()
}

/** Hears every navigation of the router: links, `router.push` and Back. Returns the function that stops it. */
export function onNavigationStart(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
