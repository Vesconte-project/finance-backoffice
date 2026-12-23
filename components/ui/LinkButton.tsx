import type { MouseEventHandler, ReactNode } from 'react'
import Link from 'next/link'
import { cn } from '@/lib/ui/cn'
import type { ButtonVariant } from './Button'
import Icon from './Icon'
import VisuallyHidden from './VisuallyHidden'
import buttonStyles from './Button.module.css'
import styles from './LinkButton.module.css'

type LinkProps = {
  href: string
  children: ReactNode
  /** Another site: opens in a new tab, with the icon and the words that say so. */
  external?: boolean
  className?: string
  /** Only from a client component. The link still goes to its page. */
  onClick?: MouseEventHandler<HTMLAnchorElement>
}

function BaseLink({ href, children, external, className, ...rest }: LinkProps & { [data: `data-${string}`]: string }) {
  // Reading an account or a ticker is recorded, so nothing is read before the link is opened.
  if (!external) return <Link href={href} prefetch={false} className={className} {...rest}>{children}</Link>
  return (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer" {...rest}>
      {children}
      <Icon name="external" size={14} />
      {' '}<VisuallyHidden>(opens in a new tab)</VisuallyHidden>
    </a>
  )
}

/** Goes to a page, dressed as a button. An action that writes is a Button. */
export default function LinkButton({ variant = 'secondary', className, ...link }: LinkProps & { variant?: ButtonVariant }) {
  return <BaseLink {...link} className={cn(buttonStyles.button, className)} data-variant={variant} />
}

/** `action`: a next step, in the link colour. `object`: the name of something with a page. */
export function TextLink({ kind = 'action', className, ...link }: LinkProps & { kind?: 'action' | 'object' }) {
  return <BaseLink {...link} className={cn(styles.link, className)} data-kind={kind} />
}
