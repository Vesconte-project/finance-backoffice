import { useId, type ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/ui/cn'
import Icon from './Icon'
import StatusMark from './StatusMark'
import styles from './Field.module.css'

type SelectFieldProps = Omit<ComponentPropsWithRef<'select'>, 'children' | 'size' | 'multiple' | 'aria-invalid' | 'aria-describedby'> & {
  /** Written inside the box, before the value. */
  label: string
  options: readonly { value: string; label: string; disabled?: boolean }[]
  error?: string
}

/** A native select. `className` goes to the outer element, every other prop to the select. */
export default function SelectField({ label, options, error, id, className, ...select }: SelectFieldProps) {
  const generated = useId()
  const selectId = id ?? generated
  const noteId = `${selectId}-note`
  return (
    <span className={cn(styles.group, className)}>
      <span className={cn(styles.box, styles.select)} data-invalid={error ? '' : undefined}>
        <label htmlFor={selectId} className={styles.inner}>{label}</label>
        <select {...select} id={selectId} className={styles.native} aria-invalid={error ? true : undefined} aria-describedby={error ? noteId : undefined}>
          {options.map(option => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
        </select>
        <Icon name="chevron-down" size={13} className={styles.chevron} />
      </span>
      {error ? <span id={noteId} className={styles.note} data-error=""><StatusMark mark="failed" size={12} />{error}</span> : null}
    </span>
  )
}
