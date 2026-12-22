'use client'

import { createContext, useContext } from 'react'

export type PanelControls = {
  close: () => void
  /** Shows one of the page's own panels, such as a form, in the place of the detail. */
  openView: (view: string) => void
}

export const PanelContext = createContext<PanelControls | null>(null)

/** The panel of the list around this component. Null outside a ListPage. */
export function usePanel(): PanelControls | null {
  return useContext(PanelContext)
}
