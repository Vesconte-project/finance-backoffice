'use client'

import type { ComponentPropsWithRef, MouseEvent } from 'react'
import { cn } from '@/lib/ui/cn'
import Icon, { type IconName } from './Icon'
import styles from './Button.module.css'

export type ButtonVariant = 'primary' | 'secondary'

type ButtonProps = Omit<ComponentPropsWithRef<'button'>, 'aria-disabled' | 'aria-busy'> & {
  variant?: ButtonVariant
  /** `confirm` is the taller button of a dialog. */
  size?: 'default' | 'confirm'
  icon?: IconName
  /** A request is on its way: the button keeps the focus, ignores clicks and says so. */
  pending?: boolean
  pendingLabel?: string
}

function refuseClick(event: MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
}

export default function Button({
  variant = 'secondary', size = 'default', icon, pending = false, pendingLabel = 'Sending',
  type = 'button', className, children, onClick, ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={cn(styles.button, className)}
      data-variant={variant}
      data-size={size}
      aria-disabled={pending || undefined}
      onClick={pending ? refuseClick : onClick}
    >
      {pending ? pendingLabel : children}
      {icon && !pending ? <Icon name={icon} size={14} /> : null}
    </button>
  )
}

type IconButtonProps = Omit<ComponentPropsWithRef<'button'>, 'children' | 'aria-label' | 'title'> & {
  icon: IconName
  /** The accessible name, also shown on hover. */
  label: string
}

export function IconButton({ icon, label, type = 'button', className, ...rest }: IconButtonProps) {
  return (
    <button {...rest} type={type} className={cn(styles.iconButton, className)} aria-label={label} title={label}>
      <Icon name={icon} />
    </button>
  )
}
