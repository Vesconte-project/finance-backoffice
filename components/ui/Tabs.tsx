import Link from 'next/link'
import styles from './Tabs.module.css'

export type TabItem = { id: string; label: string; href: string }

type TabsProps = { /** Names the navigation. */ label: string; items: readonly TabItem[]; current: string }

/** Links to the views of one object. They are pages, so they are not ARIA tabs. */
export default function Tabs({ label, items, current }: TabsProps) {
  if (items.length < 2) return null
  return (
    <nav aria-label={label} className={styles.tabs}>
      {items.map(item => (
        <Link key={item.id} href={item.href} prefetch={false} className={styles.tab} aria-current={item.id === current ? 'page' : undefined}>{item.label}</Link>
      ))}
    </nav>
  )
}
