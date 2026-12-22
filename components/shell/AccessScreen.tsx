import type { ReactNode } from 'react'
import { BrandLogo } from '@/components/brand/Brand'
import styles from './AccessScreen.module.css'

// Keep this file free of the navigation: it is what a person without access downloads.

export type AccessSituation = 'signed-out' | 'denied' | 'unavailable'

const TEXTS: Record<AccessSituation, { title: string; sentence: string }> = {
  'signed-out': { title: 'Administrative access required', sentence: 'Sign in with an authorized administrative account.' },
  denied: { title: 'Administrative access required', sentence: 'This account does not have permission to use the backoffice.' },
  unavailable: { title: 'Administrative access is temporarily unavailable', sentence: 'Your access could not be verified. Try again later.' },
}

type AccessScreenProps = {
  situation: AccessSituation
  /** Sign in when signed out, Sign out otherwise. The caller brings it with its Clerk wrapper. */
  action: ReactNode
}

/** The brand and a title, before there is a shell. */
export function AccessFrame({ title, refusal, children }: { title: string; refusal?: AccessSituation; children: ReactNode }) {
  return (
    <main className={styles.screen} data-admin-refusal={refusal}>
      <div className={styles.content}>
        <BrandLogo />
        <h1 className={styles.title}>{title}</h1>
        {children}
      </div>
    </main>
  )
}

/** Entry, refusal and unavailable. It does not say which pages exist. */
export default function AccessScreen({ situation, action }: AccessScreenProps) {
  const { title, sentence } = TEXTS[situation]
  return (
    <AccessFrame title={title} refusal={situation}>
      <p className={styles.sentence}>{sentence}</p>
      <div className={styles.action}>{action}</div>
    </AccessFrame>
  )
}
