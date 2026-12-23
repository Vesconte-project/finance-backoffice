'use client'

import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'

type Place = { inPanel: boolean; setInPanel: (inPanel: boolean) => void }
const PlaceContext = createContext<Place | null>(null)

/** Around a list whose panels can show the followed request. The open panel covers the list on a phone, so there it is said once, in the panel. */
export default function FollowPlace({ children }: { children: ReactNode }) {
  const [inPanel, setInPanel] = useState(false)
  return <PlaceContext value={useMemo(() => ({ inPanel, setInPanel }), [inPanel])}>{children}</PlaceContext>
}

/** Whether the request shows here. The one in a panel is only there while its panel is open. */
export function useFollowPlace(place: 'list' | 'panel'): boolean {
  const context = useContext(PlaceContext)
  if (!context) throw new Error('This needs a FollowPlace around it.')
  const { inPanel, setInPanel } = context
  useLayoutEffect(() => {
    if (place !== 'panel') return
    setInPanel(true)
    return () => setInPanel(false)
  }, [place, setInPanel])
  return place === 'panel' || !inPanel
}
