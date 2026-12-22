'use client'

import { createContext, useContext } from 'react'
import type { ParamChanges } from '@/lib/ui/url'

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

export type ListSteps = {
  /** The list has a change on its way, so its address is not the one the next page starts from. */
  changing: boolean
  /** Reads another page together with the other changes of the list, so that none cancels it. */
  go: (changes: ParamChanges) => void
  /** Parameters that a filter clears with the cursor. Returns the function that forgets them. */
  pin: (names: readonly string[]) => () => void
}

/** The list around a Pagination. Null outside a ListPage. */
export const ListStepsContext = createContext<ListSteps | null>(null)
