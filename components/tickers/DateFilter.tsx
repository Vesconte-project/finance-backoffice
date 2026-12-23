'use client'

import { useEffect, useRef, useState } from 'react'
import TextField from '@/components/ui/TextField'
import { useUrlParams } from '@/lib/ui/use-url-params'
import { DATE_PARAM, readDate } from '@/lib/universe/ticker-tabs'
import styles from './Tickers.module.css'

/** Time to go on to the next part of the date. */
const WAIT_MS = 500

/** Leaves out what was not known on that day. It is not the date of the document. */
export default function DateFilter() {
  const { get, change } = useUrlParams()
  const [typed, setTyped] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <span className={styles.date}>
      <span aria-hidden="true">Known by</span>
      <TextField
        type="date" label="Known by" hideLabel mono min="1900-01-01" value={typed ?? get(DATE_PARAM) ?? ''} onBlur={() => setTyped(null)}
        onChange={({ target: { value, validity } }) => {
          setTyped(value)
          clearTimeout(timer.current)
          // Half a date reads as an empty field.
          if (validity.badInput || (value && !readDate(value))) return
          timer.current = setTimeout(() => change({ [DATE_PARAM]: value || null, selected: null }, { mode: 'server' }), WAIT_MS)
        }}
      />
    </span>
  )
}
