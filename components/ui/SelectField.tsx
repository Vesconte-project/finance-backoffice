import { useId, type ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/ui/cn'
import Icon from './Icon'
import styles from './Field.module.css'

type SelectFieldProps = Omit<ComponentPropsWithRef<'select'>, 'children' | 'size' | 'multiple'> & {
  /** Written inside the box, before the value. */
  label: string
  options: readonly { value: string; label: string; disabled?: boolean }[]
}

/** A native select. `className` goes to the outer element, every other prop to the select. */
export default function SelectField({ label, options, id, className, ...select }: SelectFieldProps) {
  const generated = useId()
  const selectId = id ?? generated
  return (
    <span className={cn(styles.box, styles.select, className)}>
      <label htmlFor={selectId} className={styles.inner}>{label}</label>
      <select {...select} id={selectId} className={styles.native}>
        {options.map(option => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
      </select>
      <Icon name="chevron-down" size={13} className={styles.chevron} />
    </span>
  )
}
