/** Where a letter is text, not a command. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return target.closest('input, select, textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]') !== null
}

export function isDialogOpen(): boolean {
  return document.querySelector('dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"]') !== null
}

/**
 * A key alone, outside a field and with no dialog open. AltGr is not a modifier here:
 * Portuguese and German keyboards need it to write `[`, and Windows reports it as Ctrl+Alt.
 */
export function isPlainShortcut(event: KeyboardEvent): boolean {
  const modified = event.metaKey || ((event.ctrlKey || event.altKey) && !event.getModifierState('AltGraph'))
  return !event.defaultPrevented && !event.isComposing && !modified && !isTypingTarget(event.target) && !isDialogOpen()
}
