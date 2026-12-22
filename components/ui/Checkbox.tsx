import type { ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/ui/cn'
import styles from './Field.module.css'

type CheckboxProps = Omit<ComponentPropsWithRef<'input'>, 'type' | 'size'> & { label: string }

/** `className` goes to the label, every other prop to the input. */
export default function Checkbox({ label, className, ...input }: CheckboxProps) {
  return <label className={cn(styles.check, className)}><input {...input} type="checkbox" className={styles.checkInput} />{label}</label>
}
