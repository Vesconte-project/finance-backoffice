// @vitest-environment jsdom
import { StrictMode, useState, type ComponentProps } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import ConfirmDialog, { type ConfirmOutcome } from '@/components/ui/ConfirmDialog'

// jsdom has no showModal. This keeps the open state only: the top layer, the backdrop and
// the inert page need a real browser.
function installDialog() {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
  HTMLDialogElement.prototype.close = function close() {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
}

beforeAll(installDialog)
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

type Props = ComponentProps<typeof ConfirmDialog>

function Page({ onClose, ...props }: Partial<Props>) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Dry run</button>
      <ConfirmDialog
        title="Dry run the Europe price repair?" target="Every active ticker in Europe" effect="Nothing" effectLabel="Writes" environment="Staging"
        confirmLabel="Start dry run" check={{ href: '/data/jobs', label: 'See repair jobs' }} onConfirm={async () => ({ outcome: 'accepted' })}
        {...props} open={open} onClose={reason => { setOpen(false); onClose?.(reason) }}
      />
    </>
  )
}

function pending() {
  let answer!: (outcome: ConfirmOutcome) => void
  let lose!: (error: Error) => void
  const promise = new Promise<ConfirmOutcome>((resolve, reject) => { answer = resolve; lose = reject })
  return { onConfirm: vi.fn(() => promise), answer: (outcome: ConfirmOutcome) => act(async () => answer(outcome)), lose: () => act(async () => lose(new Error('network'))) }
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const open = async () => {
  const user = userEvent.setup()
  await user.click(button('Dry run'))
  return user
}

test('says the target, the effect, the unknowns and the environment, with the focus on Cancel', async () => {
  render(<StrictMode><Page
    details={[{ label: 'Dates', value: 'Dec 21 to Dec 22' }]} result="The tickers and dates"
    unknowns={[{ title: 'The first attempt may still be running.' }]} warnings={[{ title: 'It may overlap the nightly run.' }]}
    alternatives={[{ title: 'Fewer tickers', actionLabel: 'New dry run', onSelect: () => {} }]}
  /></StrictMode>)
  await open()
  const dialog = screen.getByRole('dialog', { name: 'Dry run the Europe price repair?' })
  expect([...dialog.querySelectorAll('dt')].map(node => `${node.textContent}: ${node.nextElementSibling?.textContent}`)).toEqual([
    'Target: Every active ticker in Europe', 'Dates: Dec 21 to Dec 22', 'Writes: Nothing', 'Result: The tickers and dates', 'Environment: Staging'])
  expect(dialog.textContent).toContain('The first attempt may still be running.')
  expect(dialog.textContent).toContain('It may overlap the nightly run.')
  expect(button('New dry run')).toBeTruthy()
  expect(document.activeElement).toBe(button('Cancel'))
})

test('an environment that was not read is not known, never a guess', async () => {
  render(<Page environment={null} />)
  await open()
  expect(screen.getByText('Environment').nextElementSibling?.textContent).toBe('Not known')
})

test.each(['Esc', 'Cancel', 'the back gesture'])('%s closes without acting and returns the focus', async way => {
  const onConfirm = vi.fn()
  const onClose = vi.fn()
  render(<Page onConfirm={onConfirm} onClose={onClose} />)
  const user = await open()
  if (way === 'Esc') await user.keyboard('{Escape}')
  else if (way === 'Cancel') await user.click(button('Cancel'))
  else fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(onConfirm).not.toHaveBeenCalled()
  expect(onClose.mock.calls).toEqual([['cancelled']])
  expect(document.activeElement).toBe(button('Dry run'))
})

test('a double click sends once, and nothing closes the dialog while it sends', async () => {
  const { onConfirm, answer } = pending()
  const onClose = vi.fn()
  render(<Page onConfirm={onConfirm} onClose={onClose} />)
  const user = await open()
  const confirm = button('Start dry run')
  // Two submits before React paints, as in a real double click.
  act(() => { confirm.click(); confirm.click() })
  await user.dblClick(button('Sending'))
  await user.keyboard('{Enter}{Escape}')
  const dialog = screen.getByRole<HTMLDialogElement>('dialog')
  expect(button('Cancel').disabled).toBe(true)
  // Chrome can close it by itself on a second Esc.
  act(() => dialog.close())
  expect(dialog.open).toBe(true)
  expect(onConfirm).toHaveBeenCalledTimes(1)
  expect(onClose).not.toHaveBeenCalled()
  await answer({ outcome: 'accepted' })
  expect(onClose.mock.calls).toEqual([['accepted']])
})

test('a known failure stays in the dialog and only the person sends again', async () => {
  const onConfirm = vi.fn<() => Promise<ConfirmOutcome>>()
    .mockResolvedValueOnce({ outcome: 'failed', message: 'The backend is not available.' })
    .mockResolvedValueOnce({ outcome: 'refused', message: 'Another run holds the lock.', code: 'MAINTENANCE_BUSY' })
  render(<Page onConfirm={onConfirm} />)
  const user = await open()
  await user.click(button('Start dry run'))
  expect(screen.getByRole('alert').textContent).toBe('It was not sentThe backend is not available.')
  expect(screen.getByRole('alert').querySelector('[data-mark="failed"]')).not.toBeNull()
  expect(onConfirm).toHaveBeenCalledTimes(1)
  await user.click(button('Start dry run'))
  expect(screen.getByRole('alert').textContent).toContain('MAINTENANCE_BUSY')
  // A refusal is not a failure.
  expect(screen.getByRole('alert').querySelector('[data-mark="failed"]')).toBeNull()
  expect(onConfirm).toHaveBeenCalledTimes(2)
})

test('a lost answer says so, leads to the list and does not offer to send again', async () => {
  const { onConfirm, lose } = pending()
  const onClose = vi.fn()
  render(<Page onConfirm={onConfirm} onClose={onClose} />)
  const user = await open()
  await user.click(button('Start dry run'))
  await lose()
  expect(screen.getByRole('alert').textContent).toContain("We don't know if it was sent")
  expect(screen.getByRole('link', { name: 'See repair jobs' }).getAttribute('href')).toBe('/data/jobs')
  expect(screen.queryByRole('button', { name: 'Start dry run' })).toBeNull()
  expect(document.activeElement).toBe(button('Close'))
  await user.click(button('Close'))
  expect(onClose.mock.calls).toEqual([['unknown']])
  expect(onConfirm).toHaveBeenCalledTimes(1)
})

test('a page can say in its own words what to do after a lost answer', async () => {
  render(<Page onConfirm={async () => ({ outcome: 'unknown' })} lostText="Check the list before starting another." />)
  const user = await open()
  await user.click(button('Start dry run'))
  expect(screen.getByRole('alert').textContent).toBe('We don\'t know if it was sentCheck the list before starting another.')
})

test('after too many requests nothing can be sent until the wait ends, also in a new opening', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-22T09:02:00Z') })
  const onConfirm = vi.fn<() => Promise<ConfirmOutcome>>(async () => ({ outcome: 'refused', message: 'Wait 20 seconds.', retryAfter: 20 }))
  render(<Page onConfirm={onConfirm} />)
  const click = (name: string) => act(async () => { fireEvent.click(button(name)) })
  await click('Dry run')
  await click('Start dry run')
  const confirm = button('Start dry run')
  expect([confirm.disabled, document.getElementById(confirm.getAttribute('aria-describedby')!)?.textContent]).toEqual([true, 'The request was refusedWait 20 seconds.'])
  expect(document.activeElement).toBe(button('Cancel'))
  await click('Cancel')
  await act(async () => { vi.advanceTimersByTime(5000) })
  await click('Dry run')
  expect([button('Start dry run').disabled, screen.getByRole('alert').textContent]).toEqual([true, 'The request was refusedWait 15 seconds.'])
  fireEvent.submit(document.querySelector('form')!)
  await act(async () => { vi.advanceTimersByTime(15_000) })
  expect([button('Start dry run').disabled, screen.getByRole('alert').textContent]).toEqual([false, 'The request was refusedYou can try again.'])
  expect(onConfirm).toHaveBeenCalledTimes(1)
  // Another refusal has its own words.
  onConfirm.mockResolvedValueOnce({ outcome: 'refused', message: 'Ask the owner.' })
  await click('Start dry run')
  expect([button('Start dry run').disabled, screen.getByRole('alert').textContent]).toEqual([false, 'The request was refusedAsk the owner.'])
})

test('the way to the list closes the dialog, also when the list is this page', async () => {
  const onClose = vi.fn()
  window.history.replaceState(null, '', '/data/jobs')
  render(<Page onConfirm={async () => ({ outcome: 'unknown' })} onClose={onClose} />)
  const user = await open()
  await user.click(button('Start dry run'))
  const link = screen.getByRole('link', { name: 'See repair jobs' })
  // In another tab, the dialog stays in this one.
  fireEvent.click(link, { ctrlKey: true })
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.click(link)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(onClose.mock.calls).toEqual([['unknown']])
})

test('no answer in time counts as lost, and a late one is still heard', async () => {
  vi.useFakeTimers()
  const { onConfirm, answer } = pending()
  const onClose = vi.fn()
  render(<Page onConfirm={onConfirm} onClose={onClose} timeoutSeconds={30} />)
  fireEvent.click(button('Dry run'))
  fireEvent.click(button('Start dry run'))
  act(() => vi.advanceTimersByTime(30_000))
  expect(screen.getByRole('alert').textContent).toContain("We don't know if it was sent")
  await answer({ outcome: 'accepted' })
  expect(onClose.mock.calls).toEqual([['accepted']])
})

test('a whole region needs its word, exactly', async () => {
  const onConfirm = vi.fn(async (): Promise<ConfirmOutcome> => ({ outcome: 'accepted' }))
  render(<Page typed="EUROPE" onConfirm={onConfirm} />)
  const user = await open()
  const field = screen.getByRole('textbox', { name: 'Type EUROPE to confirm' })
  expect(document.activeElement).toBe(field)
  await user.type(field, 'europe{Enter}')
  expect(button('Start dry run').disabled).toBe(true)
  // Enter with a disabled button must not get through either.
  fireEvent.submit(field.closest('form')!)
  expect(onConfirm).not.toHaveBeenCalled()
  await user.clear(field)
  await user.type(field, 'EUROPE{Enter}')
  expect(onConfirm).toHaveBeenCalledTimes(1)
})

test('a failure that was answered stays a failure after the time limit', async () => {
  const request = pending()
  render(<Page onConfirm={request.onConfirm} timeoutSeconds={60} />)
  await open()
  vi.useFakeTimers()
  fireEvent.click(button('Start dry run'))
  await request.answer({ outcome: 'failed', message: 'The backend did not accept it.' })
  expect(screen.getByText('It was not sent')).toBeTruthy()
  act(() => { vi.advanceTimersByTime(120_000) })
  expect(screen.getByText('It was not sent')).toBeTruthy()
  expect(screen.queryByText("We don't know if it was sent")).toBeNull()
})

test('a reason is asked for, counted and given without the spaces around it', async () => {
  const onConfirm = vi.fn(async (): Promise<ConfirmOutcome> => ({ outcome: 'accepted' }))
  render(<Page reason={{ limit: 20, note: 'It stays in the audit log.' }} typed="AF.PA" onConfirm={onConfirm} />)
  const user = await open(), reason = screen.getByLabelText<HTMLTextAreaElement>('Reason')
  expect(document.activeElement).toBe(reason)
  await user.type(screen.getByLabelText('Type AF.PA to confirm'), 'AF.PA')
  expect(button('Start dry run').disabled).toBe(true)
  await user.type(reason, '   ')
  expect(button('Start dry run').disabled).toBe(true)
  await user.type(reason, 'x'.repeat(21))
  expect(reason.getAttribute('aria-invalid')).toBe('true')
  expect(screen.getByText('Use 20 characters or fewer.')).toBeTruthy()
  expect(button('Start dry run').disabled).toBe(true)
  await user.clear(reason)
  await user.type(reason, ' Checked. ')
  expect(screen.getByText('8 of 20')).toBeTruthy()
  await user.click(button('Start dry run'))
  expect(onConfirm).toHaveBeenCalledExactlyOnceWith('Checked.')
})

test('the answer of a refused request is brought into view, which the text before it can fill', async () => {
  const seen = vi.fn(function (this: Element) { return this.textContent })
  Element.prototype.scrollIntoView = seen
  try {
    render(<Page onConfirm={async () => ({ outcome: 'refused', message: 'The plan changed.' })} />)
    const user = await open()
    expect(seen).not.toHaveBeenCalled()
    await user.click(button('Start dry run'))
    await screen.findByText('The plan changed.')
    expect(seen).toHaveReturnedWith(expect.stringContaining('The plan changed.'))
  } finally { Reflect.deleteProperty(Element.prototype, 'scrollIntoView') }
})
