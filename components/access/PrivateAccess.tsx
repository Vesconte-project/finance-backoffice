'use client'

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import Button from '@/components/ui/Button'
import FactList from '@/components/ui/FactList'
import LinkButton from '@/components/ui/LinkButton'
import PageSection from '@/components/ui/PageSection'
import PromptPanel from '@/components/ui/PromptPanel'
import SelectField from '@/components/ui/SelectField'
import StatusMark from '@/components/ui/StatusMark'
import TextField from '@/components/ui/TextField'
import { NOT_KNOWN, NOT_READ, fileSize, readDraft, readOpened, readRefusal, REASON_LIMIT, RESOURCE_TYPES, usesUuid, type Draft, type DraftErrors, type Opened, type Refusal } from '@/lib/access/resource'
import { openResource } from '@/lib/admin-api/client'
import styles from './access.module.css'

const EMPTY: Draft = { type: '', id: '', reason: '' }
const TYPES = [{ value: '', label: 'Choose' }, ...Object.entries(RESOURCE_TYPES).map(([value, label]) => ({ value, label }))]

/**
 * Opens one resource whose id is already known. The content and the reason live only in this
 * component: never in the address, the storage or a log. Nothing is sent again by itself.
 */
export default function PrivateAccess() {
  const [draft, setDraft] = useState(EMPTY)
  const [errors, setErrors] = useState<DraftErrors>({})
  const [sending, setSending] = useState(false)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [opened, setOpened] = useState<Opened | null>(null)
  const [waiting, setWaiting] = useState(false)
  // The request on its way. An answer to another one is thrown away.
  const request = useRef<object | null>(null)
  const form = useRef<HTMLFormElement>(null)

  useEffect(() => {
    // The browser may keep this page to come back to it: what it showed does not stay there.
    const leave = () => {
      const lost = request.current !== null
      request.current = null
      flushSync(() => { setDraft(EMPTY); setErrors({}); setOpened(null); setSending(false); setRefusal(lost ? NOT_KNOWN : null) })
    }
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      request.current = null
    }
  }, [])

  const seconds = refusal?.kind === 'wait' ? refusal.seconds ?? 60 : 0
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setWaiting(false), seconds * 1000)
    return () => clearTimeout(timer)
  }, [seconds, waiting])

  const write = (name: keyof Draft, value: string) => { setDraft(current => ({ ...current, [name]: value })); setErrors(current => ({ ...current, [name]: undefined })) }

  function show(found: DraftErrors) {
    setErrors(found)
    const first = (['type', 'id', 'reason'] as const).find(name => found[name])
    form.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus()
  }

  async function send() {
    if (request.current || waiting) return
    const read = readDraft(draft)
    setOpened(null)
    setRefusal(null)
    if ('errors' in read) return show(read.errors)
    const mine = request.current = {}
    setErrors({})
    setSending(true)
    let result: Opened | null = null, refused: Refusal | null = null
    try {
      const response = await openResource(read.body)
      result = await readOpened(read.body, response).catch(() => null)
      if (!result) refused = NOT_READ
    } catch (failure) { refused = readRefusal(failure) }
    if (request.current !== mine) return
    request.current = null
    // A field that is off cannot take the focus.
    flushSync(() => setSending(false))
    if (refused?.kind === 'fields') return show(refused.errors)
    setOpened(result)
    setRefusal(refused)
    setWaiting(refused?.kind === 'wait')
  }

  const submit = (event: FormEvent) => { event.preventDefault(); void send() }
  const clear = () => { setDraft(EMPTY); setErrors({}); setOpened(null); setRefusal(null) }

  return <>
    <PageSection title="Open one private resource">
      {/* The fields have no name, so not even a submit before the page is ready can write them in the address. */}
      <form ref={form} className={styles.form} onSubmit={submit} noValidate autoComplete="off">
        <WithProblem error={errors.type}>{note => <SelectField label="Type" className={styles.field} data-field="type" options={TYPES} value={draft.type} disabled={sending} aria-invalid={errors.type ? true : undefined} aria-describedby={note}
          onChange={event => write('type', event.target.value)} />}</WithProblem>
        <TextField label="Resource id" className={styles.field} mono data-field="id" value={draft.id} disabled={sending} hint={usesUuid(draft.type) ? 'A UUID' : undefined} error={errors.id} autoComplete="off" autoCapitalize="none" spellCheck={false}
          onChange={event => write('id', event.target.value)} />
        <Reason value={draft.reason} error={errors.reason} disabled={sending} onChange={value => write('reason', value)} />
        <p className={styles.text}>Opening this resource is recorded with your reason.</p>
        <div className={styles.actions}>
          <Button type="submit" variant="primary" pending={sending} pendingLabel="Opening" disabled={waiting}>Open resource</Button>
          <Button onClick={clear} disabled={sending || waiting}>Clear</Button>
        </div>
      </form>
    </PageSection>
    {refusal && refusal.kind !== 'fields' ? <PageSection title="Result"><div className={styles.form}>
      {refusal.kind === 'wait' ? <PromptPanel announce tone="warning" icon="wait" label="Too many requests" title={refusal.seconds === null ? 'Wait a minute' : `Wait ${refusal.seconds} ${refusal.seconds === 1 ? 'second' : 'seconds'}`}
        action={<Button onClick={() => void send()} disabled={waiting}>Try again</Button>} />
        : <PromptPanel announce {...refusal} action={refusal.label === 'Session ended' ? <LinkButton href="/sign-in">Sign in</LinkButton> : undefined} />}
    </div></PageSection> : null}
    {opened ? <PageSection title="Result"><Result opened={opened} /></PageSection> : null}
  </>
}

function Problem({ id, children }: { id: string; children: ReactNode }) {
  return <span id={id} className={styles.error}><StatusMark mark="failed" size={12} />{children}</span>
}

function WithProblem({ error, children }: { error?: string; children: (note: string | undefined) => ReactNode }) {
  const id = useId()
  return <div className={styles.area}>{children(error ? id : undefined)}{error ? <span className={styles.below}><Problem id={id}>{error}</Problem></span> : null}</div>
}

function Reason({ value, error, disabled, onChange }: { value: string; error?: string; disabled: boolean; onChange: (value: string) => void }) {
  const id = useId()
  return (
    <div className={styles.area}>
      <label htmlFor={id}>Reason</label>
      <textarea id={id} data-field="reason" value={value} disabled={disabled} aria-invalid={error ? true : undefined} aria-describedby={`${error ? `${id}-error ` : ''}${id}-count`} autoComplete="off" onChange={event => onChange(event.target.value)} />
      <span className={styles.below}>{error ? <Problem id={`${id}-error`}>{error}</Problem> : <span />}<span id={`${id}-count`}>{value.trim().length} of {REASON_LIMIT}</span></span>
    </div>
  )
}

function Result({ opened }: { opened: Opened }) {
  const title = useRef<HTMLDivElement>(null)
  useEffect(() => title.current?.focus(), [opened])
  return (
    <div className={styles.result} ref={title} tabIndex={-1} aria-label="Opened resource" role="group">
      <FactList items={[
        { label: 'Type', value: RESOURCE_TYPES[opened.type] }, { label: 'Resource id', value: opened.id, mono: true }, { label: 'Audit id', value: opened.auditId, copy: opened.auditId, mono: true },
        ...(opened.kind === 'file' ? [{ label: 'File', value: opened.name, mono: true }, { label: 'Size', value: fileSize(opened.file.size), mono: true }] : []),
      ]} />
      {opened.kind === 'file' ? <SaveFile file={opened.file} name={opened.name} /> : <pre className={styles.content} tabIndex={0} aria-label="Content">{opened.data}</pre>}
    </div>
  )
}

/** The file stays in the memory of this page until it is cleared. */
function SaveFile({ file, name }: { file: Blob; name: string | null }) {
  const address = useRef<string | null>(null)
  useEffect(() => () => {
    if (address.current) URL.revokeObjectURL(address.current)
    address.current = null
  }, [file])
  const save = () => {
    address.current ??= URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = address.current
    link.download = name ?? 'research-artifact'
    link.click()
  }
  return <div className={styles.gap}><Button onClick={save}>Save file</Button></div>
}
