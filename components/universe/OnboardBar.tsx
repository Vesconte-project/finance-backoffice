'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCan } from '@/components/admin/AdminPermissions'
import Button from '@/components/ui/Button'
import ConfirmDialog, { type ConfirmOutcome } from '@/components/ui/ConfirmDialog'
import { TextLink } from '@/components/ui/LinkButton'
import { writeOperation } from '@/lib/admin-api/client'
import { changedSearch } from '@/lib/ui/url'
import { waitOf } from '@/lib/ui/unread'
import { useUrlParams } from '@/lib/ui/use-url-params'
import { useWait } from '@/lib/ui/use-wait'
import { forgetLost, forgetRequest, keepLost, keepRequest, keptLost, parseLost, watchRequests, type SentRequest } from '@/lib/universe/follow'
import { CHECK_PARAM, FOLLOW_PARAM, isOneListing, judge, MOST, onboardingQuestion, PATH, type Target, type Verdict } from '@/lib/universe/onboarding'
import type { RegistryCheck } from '@/lib/universe/registry'
import { writeFailure } from '@/lib/universe/write'
import KeepFocus from './KeepFocus'
import { useSelection } from './OnboardingSelection'
import { UnreadText } from '@/components/ui/UnreadPanel'
import { useReadPage } from '@/lib/ui/use-read-page'
import styles from './Universe.module.css'

const ONE = 'tickers.request', MANY = 'tickers.backfill-bulk'

type OnboardBarProps = {
  /** What the registry said, on the page that was asked to read it. */
  check: RegistryCheck | null
  permissions: { one: string; many: string }
  environment: string | null
  /** When the page was made. Another one is another reading. */
  now: string
}
type Checked = Extract<RegistryCheck, { read: true }> & { verdict: Verdict }
type Asked = { judged: Checked; question: ReturnType<typeof onboardingQuestion>; followHref: string }

const keysOf = (targets: readonly Target[]) => targets.map(({ key }) => key)
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(key => b.includes(key))

/** Sends once. `nothing`: it was answered, and no run was started. */
async function onboard({ entries, readAt, verdict: { send } }: Checked): Promise<{ outcome: ConfirmOutcome; nothing?: string }> {
  const requests = send.map(({ key }): SentRequest => ({ action: 'onboard', registryKey: key, updatedAt: entries.find(({ registryKey }) => registryKey === key)?.updatedAt ?? null, readAt, runId: null, answered: false }))
  // Before sending, so that a lost answer can still be followed.
  requests.forEach(keepRequest)
  const forget = () => requests.forEach(({ registryKey }) => forgetRequest(registryKey))
  const [{ ticker, region, exchange }] = send, listing = { region, ...(exchange ? { exchange } : {}) }, many = send.length > 1
  try {
    const answer = await (many ? writeOperation(MANY, { body: { tickers: send.map(item => item.ticker), ...listing } }) : writeOperation(ONE, { body: { ticker, ...listing } })) as { result?: unknown; onboarding_flow_run_id?: unknown } | null
    if (!many && (answer?.result === 'already_active' || answer?.result === 'already_pending')) {
      forget()
      return { outcome: { outcome: 'accepted' }, nothing: `${ticker} ${answer.result === 'already_active' ? 'is already active' : 'already has a request'}. Nothing was started.` }
    }
    if (answer?.result !== 'scheduled') return { outcome: { outcome: 'unknown' } }
    // A bulk answer names only the run that starts the others.
    const runId = !many && typeof answer.onboarding_flow_run_id === 'string' ? answer.onboarding_flow_run_id : null
    requests.forEach(request => keepRequest({ ...request, answered: true, runId }))
    return { outcome: { outcome: 'accepted' } }
  } catch (error) {
    const outcome = writeFailure(error, many)
    if (outcome.outcome !== 'unknown') forget()
    return { outcome }
  }
}

/** What is selected, and the way to ask for it. The registry is read by the page before the question. */
export default function OnboardBar({ check, permissions, environment, now }: OnboardBarProps) {
  const { targets, select, reading, asked, ask } = useSelection()
  const can = useCan(), router = useRouter(), search = useSearchParams()
  const { change, written } = useUrlParams()
  const [, readPage] = useReadPage()
  const [nothing, setNothing] = useState<string | null>(null)
  // The open question. The page can be read again under it, and that one has no check.
  const [open, setOpen] = useState<Asked | null>(null)
  // A question that was closed without knowing if its request arrived. Following it says the rest.
  const lost = parseLost(useSyncExternalStore(watchRequests, keptLost, () => null)), followsLost = lost.length > 0 && same(search.getAll(FOLLOW_PARAM), lost)
  useEffect(() => { if (followsLost) forgetLost() }, [followsLost])
  // Read when the dialog closes, which is before this renders again.
  const unsent = useRef<string | null>(null)
  // The question was closed after sending, and the button that opened it is off.
  const answered = useRef(false)
  const bar = useRef<HTMLDivElement>(null), lostLine = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (!answered.current || open) return
    answered.current = false
    const next = lostLine.current?.querySelector('a') ?? bar.current
    next?.focus()
  })
  // On the phone the page ends above it, and what it says changes its height.
  useEffect(() => {
    const node = bar.current, { style } = document.documentElement
    if (!node || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => style.setProperty('--selection-height', `${node.offsetHeight}px`))
    observer.observe(node)
    return () => { observer.disconnect(); style.removeProperty('--selection-height') }
  }, [])
  const keys = keysOf(targets)

  // It is in the address only for the page that was asked for, or each search would read the registry again.
  const left = !reading && written(CHECK_PARAM) !== null
  // The detail closes under the question, or on a phone it would cover what is said here after it.
  const covered = open !== null && written('selected') !== null
  useEffect(() => { if (left || covered) change({ [CHECK_PARAM]: null, ...(covered ? { selected: null } : {}) }, { mode: 'browser' }) }, [change, covered, left])

  // What was read for other tickers says nothing of these.
  const answer = asked && !reading && check && same(check.keys, keys) ? check : null
  const failed = answer && !answer.read ? answer : null
  const waiting = useWait(failed?.failure ? waitOf(failed.failure) : 0, failed)
  const judged: Checked | null = answer?.read ? { ...answer, verdict: judge(targets, answer.entries) } : null
  const question = judged && !judged.verdict.blocked.length ? onboardingQuestion(judged.verdict, now) : null
  if (!open && judged && question) {
    setOpen({ judged, question, followHref: `${PATH}${changedSearch(search.toString(), { [FOLLOW_PARAM]: keysOf(judged.verdict.send), [CHECK_PARAM]: null, selected: null })}` })
  }
  const many = targets.length > 1, mixed = !isOneListing(targets)
  const missing = targets.length && !can(many ? MANY : ONE) ? (many ? permissions.many : permissions.one) : null

  return <>
    <div ref={bar} className={styles.bar} tabIndex={-1} data-keeps-focus role="group" aria-label="Selection">
      <p className={styles.count}><strong>{`${targets.length} of ${MOST} selected`}</strong></p>
      <div className={styles.said} role="status">
        {mixed ? <p>Choose one exchange at a time</p> : null}
        {missing ? <p>Needs <span className={styles.mono}>{missing}</span></p> : null}
        {nothing ? <p>{nothing}</p> : null}
        {lost.length && !followsLost ? <p ref={lostLine}>{`We don't know if the request for ${lost.length > 1 ? `${lost.length} tickers` : lost[0].split('|')[0]} was sent.`} <TextLink href={`${PATH}${changedSearch(search.toString(), { [FOLLOW_PARAM]: lost, [CHECK_PARAM]: null, selected: null })}`}>Read the registry</TextLink><KeepFocus /></p> : null}
        {failed ? <p><UnreadText name="The registry" reading={failed.failure ?? { state: 'unavailable' }} /></p> : null}
        {judged?.verdict.blocked.length ? <ul className={styles.blocked}>
          {judged.verdict.active.length ? <li>{`${judged.verdict.active.length} already active, not included.`}</li> : null}
          {judged.verdict.blocked.map(({ ticker, text, pending: waiting }) => <li key={ticker}>{text}{waiting ? <> <TextLink href={`/universe/requests?q=${encodeURIComponent(ticker)}`}>See the request</TextLink></> : null}</li>)}
        </ul> : null}
      </div>
      <div className={styles.buttons}>
        {targets.length ? <Button disabled={reading} onClick={() => select([])}>Clear</Button> : null}
        <Button variant="primary" pending={reading} pendingLabel="Reading" disabled={!targets.length || mixed || missing !== null || waiting || Boolean(judged?.verdict.blocked.length)} onClick={() => {
          setNothing(null); ask(now)
          // Asked again for the same tickers, a navigation to the same address would read nothing.
          change({ [CHECK_PARAM]: keys }, { mode: 'browser' })
          readPage()
        }}>{failed ? 'Try again' : many ? `Onboard ${targets.length} tickers` : targets.length ? `Onboard ${targets[0].ticker}` : 'Onboard'}</Button>
      </div>
    </div>
    {/* Outside the list: an open detail turns off the controls of the list that it covers. */}
    {open ? createPortal(<ConfirmDialog
      open {...open.question} environment={environment} onConfirm={async () => {
        const { outcome, nothing: text } = await onboard(open.judged)
        unsent.current = text ?? null
        return outcome
      }} check={{ href: open.followHref, label: 'Read the registry' }}
      onClose={reason => {
        ask(null); setOpen(null)
        if (reason === 'cancelled') return select(targets.filter(target => !open.judged.verdict.active.includes(target)))
        // They may be on their way, so they are not left ready to be sent again.
        select([])
        answered.current = true
        if (reason !== 'accepted') return keepLost(keysOf(open.judged.verdict.send))
        if (unsent.current) setNothing(unsent.current)
        // The address is already the one that follows it, so going there would read nothing.
        else if (same(search.getAll(FOLLOW_PARAM), keysOf(open.judged.verdict.send))) readPage()
        else router.push(open.followHref)
      }}
    />, document.body) : null}
  </>
}
