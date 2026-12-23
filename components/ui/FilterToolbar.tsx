'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { CHECKED, type FilterSpec, type FilterValues } from '@/lib/ui/filters'
import { isPlainShortcut } from '@/lib/ui/keyboard'
import Checkbox from './Checkbox'
import SegmentedControl from './SegmentedControl'
import SelectField from './SelectField'
import TextField from './TextField'
import styles from './FilterToolbar.module.css'

type FilterToolbarProps = {
  spec: FilterSpec
  values: FilterValues
  /** `typing` is true while the search may still change. */
  onChange: (param: string, value: string, typing: boolean) => void
  /** At the right end: at most two Buttons. */
  actions?: ReactNode
}

/** The filters of a list, on one line, or on two where they do not fit. ListPage keeps their values in the URL. */
export default function FilterToolbar({ spec, values, onChange, actions }: FilterToolbarProps) {
  const input = useRef<HTMLInputElement>(null)
  const { search, selects = [], checks = [], segments } = spec

  useEffect(() => {
    if (!search) return
    const focus = (event: KeyboardEvent) => {
      if (event.key !== '/' || !isPlainShortcut(event) || input.current?.closest('[inert]')) return
      event.preventDefault()
      input.current?.focus()
      input.current?.select()
    }
    document.addEventListener('keydown', focus)
    return () => document.removeEventListener('keydown', focus)
  }, [search])

  return (
    <div role="search" aria-label="Filters" className={styles.tools}>
      {search ? (
        <TextField
          ref={input}
          label={search.label}
          hideLabel
          icon="search"
          shortcut="/"
          placeholder={search.placeholder}
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          className={styles.search}
          value={values[search.param] ?? ''}
          onChange={event => onChange(search.param, event.target.value, true)}
          onKeyDown={event => { if (event.key === 'Enter') onChange(search.param, event.currentTarget.value, false) }}
        />
      ) : null}
      {/* One option is not a choice. */}
      {selects.filter(select => select.options.length > 1).map(select => (
        <SelectField
          key={select.param}
          label={select.label}
          options={select.options}
          className={styles.select}
          value={values[select.param]}
          onChange={event => onChange(select.param, event.target.value, false)}
        />
      ))}
      {checks.map(check => (
        <Checkbox
          key={check.param}
          label={check.label}
          unavailable={check.unavailable}
          checked={values[check.param] === CHECKED}
          onChange={event => onChange(check.param, event.target.checked ? CHECKED : '', false)}
        />
      ))}
      {segments || actions ? (
        <div className={styles.end}>
          {segments ? <SegmentedControl label={segments.label} options={segments.options} value={values[segments.param]} onChange={value => onChange(segments.param, value, false)} className={styles.segments} /> : null}
          {actions}
        </div>
      ) : null}
    </div>
  )
}
