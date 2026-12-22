import type { Metadata } from 'next'
import { SignIn } from '@clerk/nextjs'
import { AccessFrame } from '@/components/shell/AccessScreen'
import styles from '@/components/shell/AccessScreen.module.css'

export const metadata: Metadata = { title: 'Sign in' }

// Our tokens, so that the form follows the theme.
const APPEARANCE = {
  variables: {
    colorPrimary: 'var(--btn-bg)', colorPrimaryForeground: 'var(--btn-fg)', colorBackground: 'var(--surface)', colorForeground: 'var(--text)',
    colorMutedForeground: 'var(--text-small)', colorInput: 'var(--surface)', colorInputForeground: 'var(--text)', colorNeutral: 'var(--text)',
    colorDanger: 'var(--down)', colorRing: 'var(--accent)', borderRadius: 'var(--radius-control)',
  },
}

export default function SignInPage() {
  return <AccessFrame title="Vesconte backoffice"><div className={styles.action}><SignIn appearance={APPEARANCE} /></div></AccessFrame>
}
