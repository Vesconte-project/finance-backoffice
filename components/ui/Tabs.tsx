'use client'

import { useLayoutEffect, useRef } from 'react'
import Link from 'next/link'
import styles from './Tabs.module.css'

export type TabItem = { id: string; label: string; href: string }

type TabsProps = { /** Names the navigation. */ label: string; items: readonly TabItem[]; current: string }

/** Links to the views of one object. They are pages, so they are not ARIA tabs. */
export default function Tabs({ label, items, current }: TabsProps) {
  const list = useRef<HTMLElement>(null)
  // Only the row of tabs moves, never the page.
  useLayoutEffect(() => {
    const row = list.current, tab = row?.querySelector<HTMLElement>('[aria-current]')
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2
  }, [current])
  if (items.length < 2) return null
  return (
    <nav ref={list} aria-label={label} className={styles.tabs}>
      {items.map(item => (
        <Link key={item.id} href={item.href} prefetch={false} className={styles.tab} aria-current={item.id === current ? 'page' : undefined}>{item.label}</Link>
      ))}
    </nav>
  )
}
