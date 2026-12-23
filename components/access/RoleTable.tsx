'use client'

import { useEffect, useRef } from 'react'
import DataTableView from '@/components/ui/DataTableView'
import type { ColumnView, RowView } from '@/components/ui/table-view'
import { useUrlParams } from '@/lib/ui/use-url-params'

/** The second table of the page. It opens the panel of the list around it, through the same address. */
export default function RoleTable({ columns, rows }: { columns: readonly ColumnView[]; rows: readonly RowView[] }) {
  const { get, change } = useUrlParams()
  const selected = get('selected'), opened = useRef(false)
  // On a phone the panel takes the place of the tables, and the focus goes with it.
  useEffect(() => {
    if (!opened.current) return
    opened.current = false
    if (window.matchMedia('(max-width: 767px)').matches) document.querySelector<HTMLElement>('[data-panel-title]')?.focus()
  }, [selected])
  return (
    <DataTableView
      caption="Roles" columns={columns} rows={rows} selectedKey={selected}
      onSelect={(key, reason) => {
        opened.current = reason === 'open'
        change({ selected: key }, reason === 'move' ? { mode: 'browser', wait: 150 } : { mode: 'browser', history: selected ? 'replace' : 'push' })
      }}
    />
  )
}
