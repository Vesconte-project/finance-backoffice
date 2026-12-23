'use client'

import type { ReactNode } from 'react'
import Button, { IconButton, type ButtonVariant } from './Button'
import { usePanel } from './panel-context'

type PanelButtonProps = { /** A key of `views` in ListPage. */ view: string; children: ReactNode; variant?: ButtonVariant }

/** Opens one of the page's own panels, as in "New dry run". It renders nothing outside a ListPage. */
export default function PanelButton({ view, children, variant }: PanelButtonProps) {
  const panel = usePanel()
  return panel ? <Button variant={variant} onClick={() => panel.openView(view)}>{children}</Button> : null
}

export function PanelCloseButton({ onClose, className }: { onClose?: () => void; className?: string }) {
  const panel = usePanel()
  const close = onClose ?? panel?.close
  return close ? <IconButton icon="close" label="Close panel" className={className} onClick={close} /> : null
}
