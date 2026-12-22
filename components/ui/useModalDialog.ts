import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react'

type ModalOptions = {
  /** Esc, the back gesture of a phone and, where asked for, a click outside. */
  onDismiss: () => void
  /** While true nothing closes the dialog. */
  locked?: boolean
  /** Takes the focus on opening. Without it the browser picks the first control. */
  initialFocus?: RefObject<HTMLElement | null>
}

/**
 * Opens a `<dialog>` as a modal for as long as the component is mounted, and returns the
 * focus to where it was. Render the component only while the dialog is open.
 */
export function useModalDialog({ onDismiss, locked = false, initialFocus }: ModalOptions) {
  const dialog = useRef<HTMLDialogElement>(null)
  const latest = useRef({ onDismiss, locked })
  useLayoutEffect(() => { latest.current = { onDismiss, locked } })

  useEffect(() => {
    const node = dialog.current
    if (!node) return
    const opener = document.activeElement
    let mounted = true
    // Chrome closes on a second Esc even when `cancel` was refused, so `close` is watched too.
    const onClose = () => {
      if (!mounted || node.open) return
      if (latest.current.locked) node.showModal()
      else latest.current.onDismiss()
    }
    const onCancel = (event: Event) => {
      if (event.target !== node) return
      event.preventDefault()
      if (!latest.current.locked) latest.current.onDismiss()
    }
    node.addEventListener('close', onClose)
    node.addEventListener('cancel', onCancel)
    node.showModal()
    initialFocus?.current?.focus()
    return () => {
      mounted = false
      node.removeEventListener('close', onClose)
      node.removeEventListener('cancel', onCancel)
      if (node.open) node.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [initialFocus])

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    if (!locked) onDismiss()
  }

  return { ref: dialog, onKeyDown }
}
