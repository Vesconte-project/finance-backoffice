'use client'

import { useState } from 'react'
import TextField from '@/components/ui/TextField'
import { useUrlParams } from '@/lib/ui/use-url-params'
import styles from './access.module.css'

type Dates = { start: string; end: string }
const DAY = /^20\d{2}-\d{2}-\d{2}$/

/** The two days of "Custom dates", both included. Read on the server, they live in the address. */
export default function AuditDates({ start, end }: Dates) {
  const url = useUrlParams()
  // What is being typed, until it is a whole date.
  const [typed, setTyped] = useState<Partial<Dates>>({})
  const read = { start: url.get('start') ?? start, end: url.get('end') ?? end }
  const field = (name: keyof Dates, label: string) => (
    <TextField label={label} type="date" className={styles.date} value={typed[name] ?? read[name]}
      onChange={event => {
        const { value } = event.target, whole = DAY.test(value)
        setTyped(current => ({ ...current, [name]: whole ? undefined : value }))
        // Another period starts at its first page.
        if (whole) url.change({ ...read, [name]: value, cursor: null, from: null, to: null, selected: null }, { mode: 'server', wait: 400 })
      }}
      onBlur={() => setTyped({})}
    />
  )
  return <>{field('start', 'First day')}{field('end', 'Last day')}</>
}
