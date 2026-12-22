import MissingValue from '@/components/ui/MissingValue'
import type { Name } from '@/lib/ops/names'
import styles from './Universe.module.css'

/** A name of the dictionaries, with a code in Mono. */
export default function NameText({ name }: { name: Name | null }) {
  return name === null ? <MissingValue reason="not_recorded" /> : name.text.startsWith('Not rec') && !name.code ? <MissingValue reason="not_recorded" label={name.text} /> : <span className={name.code ? styles.mono : undefined}>{name.text}</span>
}
