'use client'

import { useState } from 'react'
import Button from '@/components/ui/Button'
import { TextLink } from '@/components/ui/LinkButton'
import styles from './Data.module.css'

const SHOWN = 60

/** Every ticker of a job, each one with its page. A series has none. */
export default function TickerNames({ symbols, series = false }: { symbols: readonly string[]; series?: boolean }) {
  const [all, setAll] = useState(false)
  return (
    <>
      <ul className={styles.tickers} aria-label={series ? 'Series' : 'Tickers'}>
        {(all ? symbols : symbols.slice(0, SHOWN)).map(symbol => <li key={symbol}>{series ? symbol : <TextLink kind="object" href={`/tickers/${encodeURIComponent(symbol)}`}>{symbol}</TextLink>}</li>)}
      </ul>
      {symbols.length > SHOWN && !all ? <Button onClick={() => setAll(true)}>{`Show all ${symbols.length}`}</Button> : null}
    </>
  )
}
