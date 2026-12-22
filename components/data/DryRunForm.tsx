'use client'

import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useCan } from '@/components/admin/AdminPermissions'
import Button from '@/components/ui/Button'
import ConfirmDialog, { type ConfirmCloseReason, type ConfirmOutcome } from '@/components/ui/ConfirmDialog'
import FactList from '@/components/ui/FactList'
import LinkButton from '@/components/ui/LinkButton'
import PromptPanel from '@/components/ui/PromptPanel'
import SelectField from '@/components/ui/SelectField'
import SidePanel from '@/components/ui/SidePanel'
import StatusMark from '@/components/ui/StatusMark'
import TextField from '@/components/ui/TextField'
import { AdminRequestError, writeOperation } from '@/lib/admin-api/client'
import { describeDryRun, DOMAIN_OPTIONS, dryRunBody, dryRunErrors, dryRunHref, isComplete, readDryRun, REGION_OPTIONS, TARGET_OPTIONS, type DryRunValues } from '@/lib/data/dry-run'
import { useUrlParams } from '@/lib/ui/use-url-params'
import { DRY_RUN_PERMISSION } from './DryRunLink'
import styles from './Data.module.css'

/** The settings of the jobs of the list that a dry run can repeat, by id. */
export type JobCopies = Record<string, { values: DryRunValues; failed: boolean }>

type FormProps = { copies: JobCopies; /** Null when it is not known. */ environment: string | null; now: string }

const LIST = { href: '/data/jobs', label: 'See repair jobs' }
const seconds = (count: number) => `Wait ${count} ${count === 1 ? 'second' : 'seconds'}.`

/** The panel that asks for a dry run. Its first values come from the address or from a job, and nothing is sent without the confirmation. */
export default function DryRunForm({ copies, ...props }: FormProps) {
  const allowed = useCan()('data-ops.jobs.create')
  const { get } = useUrlParams()
  const job = get('job'), copy = job !== null && Object.hasOwn(copies, job) ? copies[job] : null
  const initial = copy?.values ?? readDryRun(get)
  return (
    <SidePanel title="New dry run">
      {allowed
        ? <Fields key={JSON.stringify([job, initial])} initial={initial} copiedFromFailed={copy?.failed ?? false} {...props} />
        : <PromptPanel tone="warning" icon="lock" label="No permission" title="You can’t start a dry run" description="Ask the owner for this permission." detail={DRY_RUN_PERMISSION} />}
    </SidePanel>
  )
}

function Fields({ initial, copiedFromFailed, environment, now }: Omit<FormProps, 'copies'> & { initial: DryRunValues; copiedFromFailed: boolean }) {
  const router = useRouter()
  const form = useRef<HTMLFormElement>(null)
  const [values, setValues] = useState(initial)
  const [tried, setTried] = useState(false)
  const [confirming, setConfirming] = useState(() => isComplete(initial))
  const [sent, setSent] = useState<'accepted' | 'unknown' | null>(null)
  const created = useRef<string | null>(null)
  const waitUntil = useRef(0)
  const errors = tried ? dryRunErrors(values) : {}
  const set = (name: keyof DryRunValues) => ({ target }: { target: { value: string } }) => setValues(current => ({ ...current, [name]: target.value }))

  function review(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    const wrong = dryRunErrors(values)
    if (Object.keys(wrong).length === 0) setConfirming(true)
    else form.current?.querySelector<HTMLElement>(Object.keys(wrong).map(name => `[name="${name}"]`).join())?.focus()
  }

  async function send(): Promise<ConfirmOutcome> {
    const left = Math.ceil((waitUntil.current - Date.now()) / 1000)
    if (left > 0) return { outcome: 'refused', message: seconds(left) }
    try {
      const answer = await writeOperation('data-ops.jobs.create', { body: dryRunBody(values, now) }) as { job_id?: unknown } | null
      if (typeof answer?.job_id !== 'string' || !answer.job_id) return { outcome: 'unknown' }
      created.current = answer.job_id
      return { outcome: 'accepted' }
    } catch (error) {
      if (!(error instanceof AdminRequestError)) throw error
      if (error.state === 'rate-limited') waitUntil.current = Date.now() + (error.retryAfter ?? 60) * 1000
      // The sign-in comes back to this form.
      if (error.state === 'unauthorized') window.location.assign(dryRunHref(values))
      return refusal(error)
    }
  }

  function close(reason: ConfirmCloseReason) {
    setConfirming(false)
    // What had the focus before may be gone: the button of another panel, or this form.
    setTimeout(() => {
      if (document.activeElement === document.body) (form.current?.querySelector<HTMLElement>('[type="submit"]') ?? document.querySelector<HTMLElement>('[data-panel-title]'))?.focus()
    })
    if (reason === 'cancelled') return
    setSent(reason)
    if (reason === 'accepted' && created.current) router.push(`/data/jobs/${encodeURIComponent(created.current)}`)
  }

  function oneTicker() {
    setValues(current => ({ ...current, target: 'ticker', ticker: '' }))
    setConfirming(false)
    // The dialog gives the focus back when it closes, and the field exists only after that.
    setTimeout(() => form.current?.querySelector<HTMLElement>('[name="ticker"]')?.focus())
  }

  if (sent === 'unknown') return <PromptPanel tone="error" label="No answer" title="We don’t know if it was sent" description="Check the list before starting another." action={<LinkButton variant="primary" href={LIST.href}>{LIST.label}</LinkButton>} />

  const asked = isComplete(values) ? describeDryRun(values, now) : null
  return (
    <>
      <form ref={form} className={styles.form} noValidate onSubmit={review}>
        <FactList items={[{ label: 'Writes', value: 'Nothing' }]} />
        <Choice name="domain" label="Domain" options={DOMAIN_OPTIONS} value={values.domain} onChange={set('domain')} error={errors.domain} />
        <Choice name="target" label="Target" options={TARGET_OPTIONS} value={values.target} onChange={set('target')} error={errors.target} />
        {values.target === 'ticker' ? (
          <TextField
            name="ticker" label="Ticker" mono maxLength={16} autoComplete="off" autoCapitalize="characters" spellCheck={false}
            value={values.ticker} onChange={({ target }) => setValues(current => ({ ...current, ticker: target.value.toUpperCase() }))} error={errors.ticker}
          />
        ) : null}
        {values.target === 'region' ? <Choice name="region" label="Region" options={REGION_OPTIONS} value={values.region} onChange={set('region')} error={errors.region} /> : null}
        <div className={styles.dates}>
          <TextField name="from" label="From" type="date" value={values.from} onChange={set('from')} error={errors.from} />
          <TextField name="to" label="To" type="date" value={values.to} onChange={set('to')} error={errors.to} />
        </div>
        <Button type="submit" variant="primary" pending={sent === 'accepted'} pendingLabel="Opening the job">Review dry run</Button>
      </form>
      {asked ? (
        <ConfirmDialog
          open={confirming} title={asked.title} target={asked.target} details={[{ label: 'Dates', value: asked.dates, mono: true }]} effectLabel="Writes" effect="Nothing"
          result="The tickers, dates and number of parts" environment={environment}
          unknowns={copiedFromFailed ? [{ title: 'The first attempt may still be running.' }] : []}
          alternatives={values.target === 'ticker' ? [] : [{ title: 'Fewer tickers', description: 'Choose one ticker instead.', actionLabel: 'New dry run', onSelect: oneTicker }]}
          note="Repairs that write are not offered here." confirmLabel="Start dry run" onConfirm={send} onClose={close} check={LIST}
          // Longer than the two calls of the server, of 35 s at most each.
          timeoutSeconds={75}
        />
      ) : null}
    </>
  )
}

/** Only an answer that proves that no job was made. Any other is not known: a 500 can come after the job. */
function refusal({ state, statusCode, message, retryAfter }: AdminRequestError): ConfirmOutcome {
  if (state === 'unauthorized') return { outcome: 'failed', message: 'Your session ended. Sign in again.' }
  // The backend refused the session, which the sign-in would not change.
  if (statusCode === 401) return { outcome: 'refused', message: 'The backend did not accept your session. Nothing was sent.' }
  if (state === 'rate-limited') return { outcome: 'refused', message: retryAfter === null ? 'Wait a minute.' : seconds(retryAfter) }
  if (state === 'forbidden') return { outcome: 'refused', message: 'You can’t start a dry run. Ask the owner for this permission.', code: DRY_RUN_PERMISSION }
  if (statusCode === 410) return { outcome: 'refused', message: 'This domain can’t be repaired here.' }
  if (state === 'not-found') return { outcome: 'refused', message: 'This backend does not take dry runs.' }
  // The fixed sentence of the server says nothing more than ours.
  if (state === 'invalid') return { outcome: 'refused', message: 'The backend refused these settings.', code: /^Administrative request (?:was refused|failed)\.$/.test(message) ? undefined : message }
  return { outcome: 'unknown' }
}

type ChoiceProps = { name: string; label: string; options: readonly { value: string; label: string }[]; value: string; onChange: (event: { target: { value: string } }) => void; error?: string }

/** A SelectField has no place for an error, so it goes below. */
function Choice({ options, error, ...field }: ChoiceProps): ReactNode {
  const id = useId()
  return (
    <div className={styles.choice}>
      <SelectField {...field} options={[{ value: '', label: 'Choose' }, ...options]} aria-invalid={error ? true : undefined} aria-describedby={error ? id : undefined} />
      {error ? <p id={id}><StatusMark mark="failed" size={12} />{error}</p> : null}
    </div>
  )
}
