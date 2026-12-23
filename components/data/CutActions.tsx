'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useCan } from '@/components/admin/AdminPermissions'
import Button from '@/components/ui/Button'
import ConfirmDialog, { type ConfirmOutcome } from '@/components/ui/ConfirmDialog'
import { ReadOnceAfter } from '@/components/ui/ReadAgain'
import { writeOperation } from '@/lib/admin-api/client'
import { cutHref, decisions } from '@/lib/data/history-cut-view'
import type { HistoryCut, PlanChecks } from '@/lib/data/history-cuts'
import { ANSWER_SECONDS, DECISION_PERMISSION, decisionFailure, forgetDecision, isUnseen, keepDecision, keptDecision, parseDecision, REASON_LIMIT, type SentDecision } from '@/lib/data/history-decision'
import { rangeText } from '@/lib/data/names'
import { useReadPage } from '@/lib/ui/use-read-page'
import { watchRequests } from '@/lib/universe/follow'
import styles from './Data.module.css'

type Decision = SentDecision['decision']
/** What was on the screen when the button was pressed, and then what the page said when it was read again. */
type Question = { decision: Decision; digest: string; now: string; read: { checks: PlanChecks; before: number } | null }

// The backend keeps its answer for a minute.
const AFTER_ANSWER = [61], AFTER_SILENCE = [ANSWER_SECONDS + 61]

async function send(symbol: string, { decision, digest, read }: Question, reason: string): Promise<ConfirmOutcome> {
  const sent: SentDecision = { digest, decision, before: read?.before ?? 0, at: Date.now(), answered: false }
  // Before sending, so that a lost answer is still remembered.
  keepDecision(symbol, sent)
  try {
    const answer = await writeOperation('data-ops.history-restorations.decide', { body: { symbol, plan_digest: digest, decision, reason } }) as Record<string, unknown> | null
    if (typeof answer?.job_id !== 'string' || answer.plan_digest !== digest || answer.decision !== decision) return { outcome: 'unknown' }
    keepDecision(symbol, { ...sent, answered: true })
    return { outcome: 'accepted' }
  } catch (error) {
    const outcome = decisionFailure(error)
    if (outcome.outcome !== 'unknown') forgetDecision(symbol)
    return outcome
  }
}

type CutActionsProps = { cut: HistoryCut; environment: string | null; /** When the backend made its answer, and when the page was made. */ readAt: string; now: string }

/** The two answers to a ready plan. The page is read again before the question, which is about the plan that was on the screen or is not asked. */
export default function CutActions({ cut, environment, readAt, now }: CutActionsProps) {
  const allowed = useCan()('data-ops.history-restorations.decide')
  const { symbol, plan, decision: last } = cut
  const [question, setQuestion] = useState<Question | null>(null)
  const [changed, setChanged] = useState(false)
  const [reading, readPage] = useReadPage()
  // After a conflict the page is old, also when the question is only closed.
  const refused = useRef(false), closed = useRef(false), place = useRef<HTMLDivElement>(null)
  const sent = parseDecision(useSyncExternalStore(watchRequests, () => keptDecision(symbol), () => null))
  const unseen = question === null && sent && isUnseen(sent, cut, readAt) ? sent : null
  const { offered, why } = decisions(cut, now)

  // The page was read again: the question opens only on the same plan, and from here it does not change.
  if (question && !question.read && question.now !== now) {
    if (plan?.state === 'ready' && plan.digest === question.digest && offered.includes(question.decision)) setQuestion({ ...question, read: { checks: plan.checks, before: last?.attempt ?? 0 } })
    else { setQuestion(null); setChanged(true) }
  }
  // The button that opened the question may be off or gone.
  useEffect(() => {
    if (!closed.current || question !== null) return
    closed.current = false
    if (document.activeElement === document.body || place.current?.contains(document.activeElement)) place.current?.closest('aside')?.querySelector<HTMLElement>('[data-panel-title]')?.focus()
  }, [question])

  if (plan?.state !== 'ready' || (offered.length === 0 && why === null && !unseen && !changed)) return null
  const ask = (decision: Decision) => { setChanged(false); setQuestion({ decision, digest: plan.digest, now, read: null }); readPage() }
  const button = (decision: Decision, label: string) => offered.includes(decision) ? (
    <Button variant={decision === 'approve' ? 'primary' : 'secondary'} disabled={!allowed || unseen !== null || (question !== null && question.decision !== decision)} pending={reading && question?.decision === decision} pendingLabel="Reading" onClick={() => ask(decision)}>{label}</Button>
  ) : null
  const approving = question?.decision === 'approve', checks = question?.read?.checks
  return (
    <div ref={place} className={styles.refused}>
      {offered.length > 0 ? <div className={styles.decide}>{button('approve', 'Approve')}{button('reject', 'Reject')}</div> : null}
      {allowed || offered.length === 0 ? null : <p className={styles.why}>Needs <code>{DECISION_PERMISSION}</code></p>}
      {why ? <p className={styles.why}>{why}</p> : null}
      {changed ? <p className={styles.why} role="status">The plan or its state changed. Read it before you decide.</p> : null}
      {unseen ? (
        <p className={styles.why} role="status">
          {unseen.answered ? `${unseen.decision === 'approve' ? 'Approved' : 'Rejected'}. This page can take a minute to show it.` : 'We don’t know if the decision was recorded. This page shows it if it was.'}
          <ReadOnceAfter waits={unseen.answered ? AFTER_ANSWER : AFTER_SILENCE} />
        </p>
      ) : null}
      {question && checks ? (
        <ConfirmDialog
          open title={approving ? `Restore the start of ${symbol}?` : `Reject the plan for ${symbol}?`} target={symbol} environment={environment}
          details={[{ label: 'Period', value: rangeText(checks.period.from, checks.period.to), mono: true }, { label: 'Plan digest', value: question.digest, mono: true, copy: question.digest }]}
          effect={approving ? `Writes ${checks.rows.toLocaleString('en-US')} price rows and removes the cut.` : 'Writes no price. The cut stays.'}
          result={approving ? 'Indicators are rebuilt in the following nights. Older composite and rank rows come later still.' : 'The plan stops waiting. You can still approve it later.'}
          unknowns={approving ? [
            { title: 'No second source confirms these prices.', description: 'They come from one source, complete and continuous with our series.' },
            { title: 'The source may answer differently when the job runs.', description: 'The job checks the plan again, and writes nothing if it is not the same.' },
          ] : []}
          reason={{ limit: REASON_LIMIT, note: 'It stays in the audit log.' }} typed={approving ? symbol : undefined}
          confirmLabel={approving ? 'Approve plan' : 'Reject plan'} waitName="data-ops.history-restorations.decide" timeoutSeconds={ANSWER_SECONDS}
          check={{ href: cutHref(symbol), label: 'Read the decision' }} lostText="Do not send it again. The page shows the decision if it was recorded."
          onConfirm={async reason => {
            const outcome = await send(symbol, question, reason)
            refused.current = outcome.outcome === 'refused'
            return outcome
          }}
          onClose={reason => {
            closed.current = true
            setQuestion(null)
            if (reason !== 'cancelled' || refused.current) readPage()
            refused.current = false
          }}
        />
      ) : null}
    </div>
  )
}
