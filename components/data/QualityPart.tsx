import type { ReactNode } from 'react'
import PromptPanel from '@/components/ui/PromptPanel'
import Unread from '@/components/ui/Unread'
import type { ReadState } from '@/lib/ops/read'
import type { Quality, Section } from '@/lib/data/quality'
import NoRows from './NoRows'

type QualityPartProps<T> = {
  /** What the block shows, as in "Exchange coverage". */
  name: string
  reading: ReadState<Quality>
  section: (quality: Quality) => Section<T>
  /** The build that the numbers come from, when it is known. */
  buildDate?: (data: T) => string | null
  children: (data: T) => ReactNode
}

/** One section of the quality answer: its content, or why there is none. The others do not depend on it. */
export default function QualityPart<T>({ name, reading, section, buildDate, children }: QualityPartProps<T>) {
  if (reading.state !== 'ok') return <Unread name={name} reading={reading} />
  const part = section(reading.data)
  if (part.state === 'not_recorded') return <PromptPanel tone="empty" icon="minus" label="No record" title="Not recorded" description="No build has recorded this yet." />
  if (part.state === 'no_rows') return <NoRows title="No rows were returned" />
  if (part.state !== 'read') return <Unread name={name} reading={{ state: part.state }} />
  return <>{part.part ? <PartLine part={part.part} date={buildDate?.(part.data)} /> : null}{children(part.data)}</>
}

export function PartLine({ part, date }: { part: 'truncated' | 'newer_build_unfinished' | 'other'; date?: string | null }) {
  if (part === 'truncated') return <PromptPanel size="line" tone="warning" title="Only part of this was read." />
  if (part === 'other') return <PromptPanel size="line" tone="warning" title="Part of this could not be read." />
  return <PromptPanel size="line" tone="warning" title={`These numbers are from ${date ? `the build of ${date}` : 'an earlier build'}.`} description="A newer one has not finished or failed." />
}
