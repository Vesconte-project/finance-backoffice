// jsdom has no showModal. This stands in for the state only: the top layer, the backdrop,
// the inert page and the focus trap need a real browser.
export function installDialog() {
  HTMLDialogElement.prototype.showModal = function showModal() {
    if (this.open) throw new DOMException('Already open', 'InvalidStateError')
    this.open = true
  }
  HTMLDialogElement.prototype.close = function close() {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
}
