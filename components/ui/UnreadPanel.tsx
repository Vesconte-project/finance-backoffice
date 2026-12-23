'use client'

import type { ReadFailure } from '@/lib/ops/read'
import { unreadText, waitOf, type UnreadForm } from '@/lib/ui/unread'
import { useWait } from '@/lib/ui/use-wait'
import LinkButton from './LinkButton'
import PromptPanel from './PromptPanel'
import ReadAgain from './ReadAgain'
import styles from './Unread.module.css'

export type UnreadProps = {
  /** What was being read, as in "Map health". */
  name: string
  reading: ReadFailure
  /** `page`: nothing else is shown. `block`: in the place of a part. `line`: above, or beside, what is still useful. */
  form?: UnreadForm
  /** False when another button reads it again. */
  again?: boolean
  /** The address without the filters, when some were asked for. */
  clearHref?: string
  /** What the backend refused, with the words of the page for its parameters. */
  invalid?: string
  /** Replaces the sentence of a source that did not answer. */
  unavailable?: string
  /** In a line: what was read, as in "The other columns were read." */
  rest?: string
  headingLevel?: 1 | 2
}

/** Why something was not read, in the words of a line: for a sentence or a value with others around it. */
export function UnreadText({ name, reading }: Pick<UnreadProps, 'name' | 'reading'>) {
  const waiting = useWait(waitOf(reading), reading)
  const { title, description, permissions } = unreadText(reading, 'line', { name, waiting })
  return <>{[title, description].filter(Boolean).join(' ')}{permissions.length ? <> <span className={styles.permission}>{permissions.join(', ')}</span></> : null}</>
}

/** The browser half of Unread, which counts the wait. Everything it receives reaches the browser. */
export default function UnreadPanel({ name, reading, form = 'block', again = true, clearHref, unavailable, rest, headingLevel }: Omit<UnreadProps, 'invalid'>) {
  const waiting = useWait(waitOf(reading), reading)
  const { action: next, description: words, permissions, ...text } = unreadText(reading, form, { name, waiting, filtered: clearHref !== undefined })
  const description = (reading.state === 'unavailable' ? unavailable : undefined) ?? words
  const action = next === 'again' ? again && <ReadAgain disabled={waiting}>Try again</ReadAgain>
    : next === 'clear' ? <LinkButton href={clearHref!}>Clear filters</LinkButton>
    : next === 'home' ? <LinkButton href="/">Go home</LinkButton> : null
  if (form !== 'line') return <PromptPanel {...text} description={description} detail={permissions.join(', ') || undefined} action={action} headingLevel={headingLevel} />
  const said = [description, rest].filter(Boolean).join(' ')
  return <PromptPanel size="line" tone={text.tone} title={text.title} action={action}
    description={permissions.length ? <><span className={styles.permission}>{permissions.join(', ')}</span>{rest ? `. ${rest}` : null}</> : said} />
}
