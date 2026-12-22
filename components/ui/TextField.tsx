import { useId, type ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/ui/cn'
import Icon, { type IconName } from './Icon'
import Kbd from './Kbd'
import StatusMark from './StatusMark'
import VisuallyHidden from './VisuallyHidden'
import styles from './Field.module.css'

type TextFieldProps = Omit<ComponentPropsWithRef<'input'>, 'size' | 'aria-invalid' | 'aria-describedby'> & {
  label: string
  /** Keeps the label for screen readers only, as in a toolbar with a placeholder. */
  hideLabel?: boolean
  icon?: IconName
  /** The key that focuses the field, when the page has it. */
  shortcut?: string
  /** `confirm` is the taller field of a dialog. */
  size?: 'default' | 'confirm'
  mono?: boolean
  hint?: string
  error?: string
}

/** `className` goes to the outer element, every other prop to the input. */
export default function TextField({
  label, hideLabel = false, icon, shortcut, size = 'default', mono = false, hint, error, id, type = 'text', className, ...input
}: TextFieldProps) {
  const generated = useId()
  const inputId = id ?? generated
  const note = error ?? hint
  const noteId = `${inputId}-note`
  return (
    <span className={cn(styles.group, className)}>
      <label htmlFor={inputId} className={styles.label}>{hideLabel ? <VisuallyHidden>{label}</VisuallyHidden> : label}</label>
      <span className={styles.box} data-size={size} data-invalid={error ? '' : undefined}>
        {icon ? <Icon name={icon} /> : null}
        <input
          {...input}
          id={inputId}
          type={type}
          className={cn(styles.input, mono && styles.mono)}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? noteId : undefined}
        />
        {shortcut ? <span className={styles.shortcut} aria-hidden="true"><Kbd>{shortcut}</Kbd></span> : null}
      </span>
      {note ? <span id={noteId} className={styles.note} data-error={error ? '' : undefined}>{error ? <StatusMark mark="failed" size={12} /> : null}{note}</span> : null}
    </span>
  )
}
