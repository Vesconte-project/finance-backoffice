import type { ReactNode } from 'react'
import { BrandLogo } from '@/components/brand/Brand'
import styles from './MessageScreen.module.css'

/** `full`: outside the shell, so it has its own <main> and the brand. */
export default function MessageScreen({ full = false, children }: { full?: boolean; children: ReactNode }) {
  if (!full) return <div className={styles.screen}><div className={styles.content}>{children}</div></div>
  return <main className={styles.screen} data-full=""><div className={styles.content}><BrandLogo />{children}</div></main>
}
