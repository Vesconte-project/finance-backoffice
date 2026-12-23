import MissingValue from '@/components/ui/MissingValue'
import { wordsOf } from '@/components/ui/code-words'
import type { Name } from '@/lib/ops/names'
import styles from './Universe.module.css'

/** A name of the dictionaries, with a code in Mono. */
export default function NameText({ name }: { name: Name | null }) {
  if (name === null) return <MissingValue reason="not_recorded" />
  if (name.code) return <span className={`${styles.mono} ${styles.whole}`}>{wordsOf(name.text)}</span>
  return name.text.startsWith('Not rec') ? <MissingValue reason="not_recorded" label={name.text} /> : <span>{name.text}</span>
}
