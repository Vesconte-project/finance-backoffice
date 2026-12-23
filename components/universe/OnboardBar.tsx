'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCan } from '@/components/admin/AdminPermissions'
import Button from '@/components/ui/Button'
import ConfirmDialog, { type ConfirmOutcome } from '@/components/ui/ConfirmDialog'
import { TextLink } from '@/components/ui/LinkButton'
import { writeOperation } from '@/lib/admin-api/client'
import { changedSearch } from '@/lib/ui/url'
import { useUrlParams } from '@/lib/ui/use-url-params'
import { forgetRequest, keepRequest, type SentRequest } from '@/lib/universe/follow'
import { CHECK_PARAM, FOLLOW_PARAM, isOneListing, judge, MOST, onboardingQuestion, PATH, type Target, type Verdict } from '@/lib/universe/onboarding'
import type { RegistryCheck } from '@/lib/universe/registry'
import { writeFailure } from '@/lib/universe/write'
import { useSelection } from './OnboardingSelection'
import { UnreadText } from './Unread'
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
  const [nothing, setNothing] = useState<string | null>(null)
  // The open question. The page can be read again under it, and that one has no check.
  const [open, setOpen] = useState<Asked | null>(null)
  // A question that was closed without knowing if its request arrived.
  const [lost, setLost] = useState<readonly Target[] | null>(null)
  // Read when the dialog closes, which is before this renders again.
  const unsent = useRef<string | null>(null)
  const keys = keysOf(targets)

  // It is in the address only for the page that was asked for, or each search would read the registry again.
  const left = !reading && written(CHECK_PARAM) !== null
  useEffect(() => { if (left) change({ [CHECK_PARAM]: null }, { mode: 'browser' }) }, [change, left])

  // What was read for other tickers says nothing of these.
  const answer = asked && !reading && check && same(check.keys, keys) ? check : null
  const failed = answer && !answer.read ? answer : null
  const judged: Checked | null = answer?.read ? { ...answer, verdict: judge(targets, answer.entries) } : null
  const question = judged && !judged.verdict.blocked.length ? onboardingQuestion(judged.verdict, now) : null
  if (!open && judged && question) {
    setOpen({ judged, question, followHref: `${PATH}${changedSearch(search.toString(), { [FOLLOW_PARAM]: keysOf(judged.verdict.send), [CHECK_PARAM]: null })}` })
  }
  if (lost && same(search.getAll(FOLLOW_PARAM), keysOf(lost))) setLost(null)
  const many = targets.length > 1, mixed = !isOneListing(targets)
  const missing = targets.length && !can(many ? MANY : ONE) ? (many ? permissions.many : permissions.one) : null

  return <>
    <div className={styles.bar} role="group" aria-label="Selection">
      <p className={styles.count}><strong>{`${targets.length} of ${MOST} selected`}</strong></p>
      <div className={styles.said} role="status">
        {mixed ? <p>Choose one exchange at a time</p> : null}
        {missing ? <p>Needs <span className={styles.mono}>{missing}</span></p> : null}
        {nothing ? <p>{nothing}</p> : null}
        {lost ? <p>{`We don't know if the request for ${lost.length > 1 ? `${lost.length} tickers` : lost[0].ticker} was sent.`} <TextLink href={`${PATH}${changedSearch(search.toString(), { [FOLLOW_PARAM]: keysOf(lost), [CHECK_PARAM]: null })}`}>Read the registry</TextLink></p> : null}
        {failed ? <p><UnreadText name="The registry" failure={failed.failure ?? { state: 'unavailable' }} /></p> : null}
        {judged?.verdict.blocked.length ? <ul className={styles.blocked}>
          {judged.verdict.active.length ? <li>{`${judged.verdict.active.length} already active, not included.`}</li> : null}
          {judged.verdict.blocked.map(({ ticker, text, pending: waiting }) => <li key={ticker}>{text}{waiting ? <> <TextLink href={`/universe/requests?q=${encodeURIComponent(ticker)}`}>See the request</TextLink></> : null}</li>)}
        </ul> : null}
      </div>
      <div className={styles.buttons}>
        {targets.length ? <Button disabled={reading} onClick={() => select([])}>Clear</Button> : null}
        <Button variant="primary" pending={reading} pendingLabel="Reading" disabled={!targets.length || mixed || missing !== null || Boolean(judged?.verdict.blocked.length)} onClick={() => {
          setNothing(null); ask(now)
          // Asked again for the same tickers, a navigation to the same address would read nothing.
          change({ [CHECK_PARAM]: keys }, { mode: 'browser' })
          router.refresh()
        }}>{failed ? 'Try again' : many ? `Onboard ${targets.length} tickers` : targets.length ? `Onboard ${targets[0].ticker}` : 'Onboard'}</Button>
      </div>
    </div>
    {open ? <ConfirmDialog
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
        if (reason !== 'accepted') return setLost(open.judged.verdict.send)
        if (unsent.current) setNothing(unsent.current)
        else router.push(open.followHref)
      }}
    /> : null}
  </>
}
