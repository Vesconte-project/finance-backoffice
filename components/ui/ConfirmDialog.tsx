'use client'

import { useEffect, useId, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import Button from './Button'
import FactList, { type Fact } from './FactList'
import Icon from './Icon'
import LinkButton from './LinkButton'
import StatusMark from './StatusMark'
import TextField from './TextField'
import { useModalDialog } from './useModalDialog'
import styles from './ConfirmDialog.module.css'

/**
 * What is known after sending. `accepted` is not `completed`: follow it with ActionStatus.
 * `failed` and `refused` need proof that nothing was accepted. Without an answer it is `unknown`.
 */
export type ConfirmOutcome =
  | { outcome: 'accepted' }
  | { outcome: 'failed'; message: string; code?: string }
  | { outcome: 'refused'; message: string; code?: string }
  | { outcome: 'unknown' }

/** `unknown`: the dialog was closed without knowing if the request arrived. */
export type ConfirmCloseReason = 'cancelled' | 'accepted' | 'unknown'

export type ConfirmNote = { title: string; description?: string }

export type ConfirmAlternative = ConfirmNote & { actionLabel: string } & ({ href: string } | { onSelect: () => void })

type ConfirmDialogProps = {
  open: boolean
  /** A question with a verb and the target: "Dry run the Europe price repair?" */
  title: string
  target: string
  /** What happens, or what is written. */
  effect: string
  effectLabel?: string
  /** Facts between the target and the effect, such as the dates. */
  details?: readonly Fact[]
  /** What comes back. */
  result?: string
  /** Null when it was not read: it is shown as not known. */
  environment: string | null
  /** What nobody knows yet and matters for the decision. */
  unknowns?: readonly ConfirmNote[]
  warnings?: readonly ConfirmNote[]
  alternatives?: readonly ConfirmAlternative[]
  /** A word to type, only for a write over a whole region or domain. */
  typed?: string
  /** One short sentence beside the buttons. */
  note?: string
  confirmLabel: string
  /**
   * Sends once. A rejected promise counts as `unknown`, because the request may have
   * arrived. Nothing here sends again by itself.
   */
  onConfirm: () => Promise<ConfirmOutcome>
  onClose: (reason: ConfirmCloseReason) => void
  /** Where to look when the answer was lost. */
  check: { href: string; label: string }
  /** After this long without an answer the outcome is `unknown`. */
  timeoutSeconds?: number
}

type Phase = { name: 'ready' } | { name: 'sending' } | { name: 'lost' } | { name: 'failed' | 'refused'; message: string; code?: string }

/** Confirms one write. Closed, it renders nothing, so each opening starts clean. */
export default function ConfirmDialog({ open, ...props }: ConfirmDialogProps) {
  return open ? <OpenDialog {...props} /> : null
}

function OpenDialog({
  title, target, effect, effectLabel = 'Effect', details = [], result, environment, unknowns = [], warnings = [],
  alternatives = [], typed, note, confirmLabel, onConfirm, onClose, check, timeoutSeconds = 60,
}: Omit<ConfirmDialogProps, 'open'>) {
  const titleId = useId()
  const cancel = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const inFlight = useRef(false)
  const mounted = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [phase, setPhase] = useState<Phase>({ name: 'ready' })
  const [word, setWord] = useState('')
  const sending = phase.name === 'sending'
  const lost = phase.name === 'lost'
  const matches = typed === undefined || word === typed
  const dismiss = () => onClose(lost ? 'unknown' : 'cancelled')
  const { ref, onKeyDown } = useModalDialog({ onDismiss: dismiss, locked: sending, initialFocus: typed === undefined ? cancel : field })

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearTimeout(timer.current)
    }
  }, [])

  // The confirm button is gone, and the focus with it.
  useEffect(() => { if (lost) cancel.current?.focus() }, [lost])

  function settle(outcome: ConfirmOutcome) {
    clearTimeout(timer.current)
    if (!mounted.current) return
    if (outcome.outcome === 'accepted') return onClose('accepted')
    if (outcome.outcome === 'failed' || outcome.outcome === 'refused') {
      inFlight.current = false
      setPhase({ name: outcome.outcome, message: outcome.message, code: outcome.code })
      return
    }
    // Still in flight on purpose: a request that may have arrived is not sent again from here.
    setPhase({ name: 'lost' })
  }

  async function send(event: FormEvent) {
    event.preventDefault()
    event.stopPropagation()
    if (inFlight.current || !matches) return
    // A ref, because a second click can arrive before the state is painted.
    inFlight.current = true
    setPhase({ name: 'sending' })
    timer.current = setTimeout(() => { if (mounted.current) setPhase({ name: 'lost' }) }, timeoutSeconds * 1000)
    let outcome: ConfirmOutcome
    try {
      outcome = await onConfirm()
    } catch {
      outcome = { outcome: 'unknown' }
    }
    settle(outcome)
  }

  // The list may be the page under this dialog. In a new tab, the dialog stays in this one.
  function closeOnLink(event: MouseEvent) {
    if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) onClose('unknown')
  }

  const facts: Fact[] = [
    { label: 'Target', value: target },
    ...details,
    { label: effectLabel, value: effect },
    ...(result === undefined ? [] : [{ label: 'Result', value: result }]),
    { label: 'Environment', value: environment },
  ]

  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby={titleId} onKeyDown={onKeyDown}>
      <form className={styles.form} onSubmit={send}>
        <h2 id={titleId} className={styles.title}>{title}</h2>
        <div className={styles.content}>
          <div className={styles.facts}><FactList items={facts} labelWidth={96} /></div>
          {unknowns.map(item => <Note key={item.title} {...item}><StatusMark mark="unknown" /></Note>)}
          {warnings.map(item => <Note key={item.title} {...item}><Icon name="warning" size={14} /></Note>)}
          {lost ? null : alternatives.map(item => (
            <div key={item.title} className={styles.alternative}>
              <div>
                <p className={styles.strong}>{item.title}</p>
                {item.description ? <p className={styles.muted}>{item.description}</p> : null}
              </div>
              {'href' in item && !sending
                ? <LinkButton href={item.href}>{item.actionLabel}</LinkButton>
                : <Button disabled={sending} onClick={'onSelect' in item ? item.onSelect : undefined}>{item.actionLabel}</Button>}
            </div>
          ))}
          <div role="alert">
            {phase.name === 'failed' || phase.name === 'refused' ? (
              <Note title={phase.name === 'failed' ? 'It was not sent' : 'The request was refused'} description={phase.message} code={phase.code}>
                <StatusMark mark={phase.name} />
              </Note>
            ) : null}
            {lost ? (
              <Note title="We don't know if it was sent" description="Check the list before you send it again."><StatusMark mark="unknown" /></Note>
            ) : null}
          </div>
        </div>
        <div className={styles.footer}>
          {typed !== undefined && !lost ? (
            <TextField
              ref={field} className={styles.typed} label={`Type ${typed} to confirm`} size="confirm" mono value={word} readOnly={sending}
              autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={event => setWord(event.target.value)}
            />
          ) : note ? <p className={styles.note}>{note}</p> : null}
          <div className={styles.actions}>
            <Button ref={cancel} className={styles.cancel} size="confirm" disabled={sending} onClick={dismiss}>{lost ? 'Close' : 'Cancel'}</Button>
            {lost
              ? <LinkButton href={check.href} variant="primary" className={styles.check} onClick={closeOnLink}>{check.label}</LinkButton>
              : <Button type="submit" size="confirm" variant="primary" pending={sending} disabled={!matches}>{confirmLabel}</Button>}
          </div>
        </div>
      </form>
    </dialog>
  )
}

function Note({ title, description, code, children }: ConfirmNote & { code?: string; children: ReactNode }) {
  return (
    <div className={styles.block}>
      <span className={styles.mark}>{children}</span>
      <div>
        <p className={styles.strong}>{title}</p>
        {description ? <p className={styles.muted}>{description}</p> : null}
        {code ? <p className={styles.code}>{code}</p> : null}
      </div>
    </div>
  )
}
