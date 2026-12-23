'use client'

import { useState } from 'react'
import SelectField from '@/components/ui/SelectField'
import TextField from '@/components/ui/TextField'
import VisuallyHidden from '@/components/ui/VisuallyHidden'
import { useUrlParams } from '@/lib/ui/use-url-params'
import styles from './customers.module.css'

const CHOICES = ['1', '3', '6', '12']
const MONTH = /^20\d{2}-(?:0[1-9]|1[0-2])$/

type UsageFiltersProps = {
  /** The final month that was read, as `2026-11`. Empty when the address has one that can't be used. */
  to: string
  months: string
  /** The month in course. */
  latest: string
  note: string
}

/** Each choice is read on the server, and lives in the address. */
export default function UsageFilters({ to, months, latest, note }: UsageFiltersProps) {
  const url = useUrlParams()
  // What is being typed, until it is a whole month.
  const [typed, setTyped] = useState<string | null>(null)
  // An address that can't be used shows no month and the usual number of them.
  const inUrl = { to: url.get('to') ?? '', months: url.get('months') ?? '' }
  const chosen = /^(?:[1-9]|1[0-2])$/.test(inUrl.months) ? inUrl.months : months
  return (
    <div role="search" aria-label="Filters" className={styles.tools} aria-busy={url.pending || undefined}>
      <TextField
        label="Final month" type="month" className={styles.month} max={latest} value={typed ?? (MONTH.test(inUrl.to) ? inUrl.to : to)}
        onChange={event => {
          const { value } = event.target
          const whole = MONTH.test(value)
          setTyped(whole ? null : value)
          if (whole) url.change({ to: value }, { mode: 'server', wait: 300 })
        }}
        onBlur={() => setTyped(null)}
      />
      <SelectField
        label="Months" value={chosen} options={(CHOICES.includes(chosen) ? CHOICES : [...CHOICES, chosen]).map(value => ({ value, label: value }))}
        onChange={event => url.change({ months: event.target.value }, { mode: 'server' })}
      />
      <p className={styles.unit}>{url.changing ? 'Reading' : note}</p>
      <VisuallyHidden live>{url.changing ? 'Reading the usage' : ''}</VisuallyHidden>
    </div>
  )
}
