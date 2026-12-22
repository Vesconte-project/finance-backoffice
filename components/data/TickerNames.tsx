'use client'

import { useState } from 'react'
import Button from '@/components/ui/Button'
import { TextLink } from '@/components/ui/LinkButton'
import styles from './Data.module.css'

const SHOWN = 60

/** Every ticker of a job, each one with its page. */
export default function TickerNames({ symbols }: { symbols: readonly string[] }) {
  const [all, setAll] = useState(false)
  return (
    <>
      <ul className={styles.tickers} aria-label="Tickers">
        {(all ? symbols : symbols.slice(0, SHOWN)).map(symbol => <li key={symbol}><TextLink kind="object" href={`/tickers/${encodeURIComponent(symbol)}`}>{symbol}</TextLink></li>)}
      </ul>
      {symbols.length > SHOWN && !all ? <Button onClick={() => setAll(true)}>{`Show all ${symbols.length}`}</Button> : null}
    </>
  )
}
