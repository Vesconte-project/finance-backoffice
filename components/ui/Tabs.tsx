'use client'

import { useEffect, useRef } from 'react'
import Link, { useLinkStatus } from 'next/link'
import styles from './Tabs.module.css'

export type TabItem = { id: string; label: string; href: string }

type TabsProps = { /** Names the navigation. */ label: string; items: readonly TabItem[]; current: string }

/** Inside a link that was followed, until its page arrives: the styles mark that link. */
function Pending() {
  return useLinkStatus().pending ? <span hidden data-pending="" /> : null
}

/** Links to the views of one object. They are pages, so they are not ARIA tabs. */
export default function Tabs({ label, items, current }: TabsProps) {
  const nav = useRef<HTMLElement>(null)

  // On a phone the row is wider than the screen, and the current view may start outside it.
  useEffect(() => {
    const row = nav.current, tab = row?.querySelector('[aria-current]')
    if (!row || !tab) return
    const { left, right } = row.getBoundingClientRect(), place = tab.getBoundingClientRect()
    if (place.right > right) row.scrollLeft += place.right - right
    else if (place.left < left) row.scrollLeft += place.left - left
  }, [current])

  if (items.length < 2) return null
  return (
    <nav ref={nav} aria-label={label} className={styles.tabs}>
      {items.map(item => (
        <Link key={item.id} href={item.href} prefetch={false} className={styles.tab} aria-current={item.id === current ? 'page' : undefined}>{item.label}<Pending /></Link>
      ))}
    </nav>
  )
}
