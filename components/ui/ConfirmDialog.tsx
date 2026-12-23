'use client'

import { useEffect, useId, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { waitText } from '@/lib/ui/unread'
import { useWait } from '@/lib/ui/use-wait'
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
 * `retryAfter`: too many requests. Nothing can be sent for that many seconds, even if the dialog is opened again.
 */
export type ConfirmOutcome =
  | { outcome: 'accepted' }
  | { outcome: 'failed'; message: string; code?: string }
  | { outcome: 'refused'; message: string; code?: string; retryAfter?: number }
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
  /** Asks why, in a text of 1 to `limit` characters. `note` says who reads it. */
  reason?: { limit: number; note?: string }
  /** One short sentence beside the buttons. */
  note?: string
  confirmLabel: string
  /**
   * Sends once. A rejected promise counts as `unknown`, because the request may have
   * arrived. Nothing here sends again by itself. `reason`: what was typed, without the spaces around it.
   */
  onConfirm: (reason: string) => Promise<ConfirmOutcome>
  onClose: (reason: ConfirmCloseReason) => void
  /** Where to look when the answer was lost. */
  check: { href: string; label: string }
  /** What to do then, when the general sentence does not serve. */
  lostText?: string
  /** The same for every dialog of one write. With it, the wait after too many requests lasts also when this component is removed. */
  waitName?: string
  /** After this long without an answer the outcome is `unknown`. */
  timeoutSeconds?: number
}

type Phase = { name: 'ready' } | { name: 'sending' } | { name: 'lost' } | { name: 'failed' | 'refused'; message: string; code?: string }

type Hold = { seconds: number; until: number }

/** When each wait ends, by `waitName`. Only in the browser, and until the page is loaded again. */
export const writeWaits = new Map<string, number>()

function heldFor(name: string | undefined): Hold | null {
  const until = name === undefined ? undefined : writeWaits.get(name), left = until === undefined ? 0 : until - Date.now()
  return until === undefined || left <= 0 ? null : { seconds: left / 1000, until }
}

/** Confirms one write. Closed, it renders nothing, so each opening starts clean. */
export default function ConfirmDialog({ open, waitName, ...props }: ConfirmDialogProps) {
  // Here, because it lasts longer than one opening.
  const [hold, setHold] = useState(() => heldFor(waitName))
  const waiting = useWait(hold?.seconds ?? 0, hold)
  function keep(next: Hold | null) {
    setHold(next)
    if (waitName === undefined) return
    if (next) writeWaits.set(waitName, next.until)
    else writeWaits.delete(waitName)
  }
  return open ? <OpenDialog {...props} hold={hold} waiting={waiting} onHold={keep} /> : null
}

function OpenDialog({
  title, target, effect, effectLabel = 'Effect', details = [], result, environment, unknowns = [], warnings = [],
  alternatives = [], typed, reason, note, confirmLabel, onConfirm, onClose, check,
  lostText = 'Check the list before you send it again.', timeoutSeconds = 60, hold, waiting, onHold,
}: Omit<ConfirmDialogProps, 'open' | 'waitName'> & { hold: Hold | null; waiting: boolean; /** Null forgets it: another request goes out. */ onHold: (hold: Hold | null) => void }) {
  const titleId = useId()
  const reasonId = useId()
  const cancel = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const answer = useRef<HTMLDivElement>(null)
  const inFlight = useRef(false)
  const mounted = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [phase, setPhase] = useState<Phase>({ name: 'ready' })
  const [word, setWord] = useState('')
  const [why, setWhy] = useState('')
  // The wait of an earlier opening, as it was when this one opened.
  const [left] = useState(() => (hold && waiting ? Math.max(1, Math.ceil((hold.until - Date.now()) / 1000)) : null))
  const sending = phase.name === 'sending'
  const lost = phase.name === 'lost'
  const said = why.trim(), tooLong = reason !== undefined && said.length > reason.limit
  const matches = (typed === undefined || word === typed) && (reason === undefined || (said !== '' && !tooLong))
  const dismiss = () => onClose(lost ? 'unknown' : 'cancelled')
  const { ref, onKeyDown } = useModalDialog({ onDismiss: dismiss, locked: sending, initialFocus: reason ? area : typed === undefined ? cancel : field })

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearTimeout(timer.current)
    }
  }, [])

  // The confirm button is gone or off, and the focus with it.
  useEffect(() => { if (lost || waiting) cancel.current?.focus() }, [lost, waiting])

  // The answer comes at the end of a content that scrolls.
  useEffect(() => { if (phase.name !== 'ready' && phase.name !== 'sending') answer.current?.scrollIntoView?.({ block: 'nearest' }) }, [phase])

  function settle(outcome: ConfirmOutcome) {
    clearTimeout(timer.current)
    // Also when the dialog is gone: the wait is of the backend.
    if (outcome.outcome === 'refused' && outcome.retryAfter) onHold({ seconds: outcome.retryAfter, until: Date.now() + outcome.retryAfter * 1000 })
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
    if (inFlight.current || !matches || waiting) return
    // A ref, because a second click can arrive before the state is painted.
    inFlight.current = true
    onHold(null)
    setPhase({ name: 'sending' })
    timer.current = setTimeout(() => { if (mounted.current) setPhase({ name: 'lost' }) }, timeoutSeconds * 1000)
    let outcome: ConfirmOutcome
    try {
      outcome = await onConfirm(said)
    } catch {
      outcome = { outcome: 'unknown' }
    }
    settle(outcome)
  }

  // The list may be the page under this dialog. In a new tab, the dialog stays in this one.
  function closeOnLink(event: MouseEvent) {
    if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) onClose('unknown')
  }

  const refused = phase.name === 'failed' || phase.name === 'refused' ? phase
    : phase.name === 'ready' && left !== null ? { name: 'refused' as const, message: `${waitText(left, true)}.`, code: undefined } : null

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
          {reason && !lost ? (
            <div className={styles.reason}>
              <label htmlFor={`${reasonId}-text`}>Reason</label>
              <textarea ref={area} id={`${reasonId}-text`} value={why} readOnly={sending} aria-invalid={tooLong || undefined} aria-describedby={`${reasonId}-count`} autoComplete="off" onChange={event => setWhy(event.target.value)} />
              <span id={`${reasonId}-count`} className={styles.below}><span>{tooLong ? `Use ${reason.limit} characters or fewer.` : reason.note}</span> <span>{said.length} of {reason.limit}</span></span>
            </div>
          ) : null}
          <div ref={answer} role="alert">
            {refused ? (
              <Note title={refused.name === 'failed' ? 'It was not sent' : 'The request was refused'} description={hold && !waiting ? `${waitText(null, false)}.` : refused.message} code={refused.code} id={reasonId}>
                <StatusMark mark={refused.name} />
              </Note>
            ) : null}
            {lost ? (
              <Note title="We don't know if it was sent" description={lostText}><StatusMark mark="unknown" /></Note>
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
              : <Button type="submit" size="confirm" variant="primary" pending={sending} disabled={!matches || waiting} aria-describedby={waiting ? reasonId : undefined}>{confirmLabel}</Button>}
          </div>
        </div>
      </form>
    </dialog>
  )
}

function Note({ title, description, code, id, children }: ConfirmNote & { code?: string; id?: string; children: ReactNode }) {
  return (
    <div className={styles.block}>
      <span className={styles.mark}>{children}</span>
      <div id={id}>
        <p className={styles.strong}>{title}</p>
        {description ? <p className={styles.muted}>{description}</p> : null}
        {code ? <p className={styles.code}>{code}</p> : null}
      </div>
    </div>
  )
}
