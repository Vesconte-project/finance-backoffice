'use client'

import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { cn } from '@/lib/ui/cn'
import VisuallyHidden from './VisuallyHidden'
import styles from './SegmentedControl.module.css'

export type Segment<T extends string> = {
  value: T
  label: string
  /** Null when the count was not read: no number is shown and the name says so. */
  count?: number | null
}

type SegmentedControlProps<T extends string> = {
  label: string
  options: readonly Segment<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}

/**
 * One choice among a few, with the sliding bubble of the site. Arrows, Home and End move
 * the choice. One option is not a choice, so the control does not render.
 */
export default function SegmentedControl<T extends string>({ label, options, value, onChange, className }: SegmentedControlProps<T>) {
  const root = useRef<HTMLDivElement>(null)
  const bubble = useRef<HTMLSpanElement>(null)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const active = options.findIndex(option => option.value === value)

  useLayoutEffect(() => {
    const track = root.current
    const drop = bubble.current
    if (!track || !drop) return
    const place = () => {
      const button = buttons.current[active]
      // Without a measured button the option paints its own background instead.
      if (!button || button.offsetWidth === 0) {
        delete track.dataset.placed
        return
      }
      drop.style.width = `${button.offsetWidth}px`
      drop.style.transform = `translateX(${button.offsetLeft}px)`
      // The first position is a fact, not a movement: it is painted before transitions start.
      if (track.dataset.placed === undefined) void drop.offsetWidth
      track.dataset.placed = ''
    }
    place()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(place)
    observer.observe(track)
    for (const button of buttons.current) if (button) observer.observe(button)
    return () => observer.disconnect()
  }, [active, options])

  if (options.length < 2) return null

  function handleKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const last = options.length - 1
    const from = Math.max(0, active)
    const next = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? (from === last ? 0 : from + 1)
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? (from === 0 ? last : from - 1)
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last : null
    if (next === null) return
    event.preventDefault()
    event.stopPropagation()
    buttons.current[next]?.focus()
    if (next !== active) onChange(options[next].value)
  }

  return (
    <div ref={root} role="radiogroup" aria-label={label} className={cn(styles.track, className)} onKeyDown={handleKeyDown}>
      <span ref={bubble} className={styles.bubble} aria-hidden="true" />
      {options.map((option, index) => (
        <button
          key={option.value}
          ref={node => { buttons.current[index] = node }}
          type="button"
          role="radio"
          aria-checked={index === active}
          tabIndex={index === Math.max(0, active) ? 0 : -1}
          className={styles.option}
          onClick={() => { if (index !== active) onChange(option.value) }}
        >
          {option.label}
          {typeof option.count === 'number' && Number.isFinite(option.count) ? ` ${option.count}` : null}
          {option.count === null ? <VisuallyHidden>, count not known</VisuallyHidden> : null}
        </button>
      ))}
    </div>
  )
}
