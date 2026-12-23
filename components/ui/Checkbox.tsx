import { useId, type ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/ui/cn'
import styles from './Field.module.css'

type CheckboxProps = Omit<ComponentPropsWithRef<'input'>, 'type' | 'size'> & {
  label: string
  /** Why it cannot be chosen now. It turns the option off and is written after the label. */
  unavailable?: string
}

/** `className` goes to the label, every other prop to the input. */
export default function Checkbox({ label, unavailable, className, ...input }: CheckboxProps) {
  const reason = useId()
  return (
    <label className={cn(styles.check, className)}>
      <input {...input} type="checkbox" className={styles.checkInput} {...(unavailable ? { disabled: true, 'aria-describedby': reason } : {})} />
      <span>{label}{unavailable ? <span id={reason} className={styles.reason}>. {unavailable}</span> : null}</span>
    </label>
  )
}
