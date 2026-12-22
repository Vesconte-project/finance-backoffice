'use client'

import { useEffect, useRef, useState } from 'react'
import { IconButton } from './Button'
import VisuallyHidden from './VisuallyHidden'
import styles from './CopyButton.module.css'

type CopyButtonProps = { /** The whole text, even when the page shows it shortened. */ text: string; /** What is copied, as in "Entity id". */ subject: string }

export default function CopyButton({ text, subject }: CopyButtonProps) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    window.clearTimeout(timer.current)
    let next: 'copied' | 'failed' = 'copied'
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      next = 'failed'
    }
    setResult(next)
    timer.current = window.setTimeout(() => setResult(null), 2000)
  }

  return (
    <span className={styles.copy}>
      <IconButton icon={result === 'copied' ? 'check' : 'copy'} label={`Copy ${subject}`} onClick={copy} />
      {result === 'failed' ? <span className={styles.failed} aria-hidden="true">Not copied</span> : null}
      <VisuallyHidden live>{result === 'copied' ? `${subject} copied` : result === 'failed' ? `${subject} not copied` : ''}</VisuallyHidden>
    </span>
  )
}
