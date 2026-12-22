'use client'

import { useMemo, type ReactNode } from 'react'
import DataTableView from '@/components/ui/DataTableView'
import Pagination from '@/components/ui/Pagination'
import SelectField from '@/components/ui/SelectField'
import { ListStepsContext, type ListSteps } from '@/components/ui/panel-context'
import type { ColumnView, RowView } from '@/components/ui/table-view'
import { readFilters, type FilterOption, type FilterSpec } from '@/lib/ui/filters'
import { OFFSET_PARAM, readOffset } from '@/lib/ui/pagination'
import { useUrlParams } from '@/lib/ui/use-url-params'
import { SELECTED_PARAM, useSelection } from './DataFrame'
import styles from './Data.module.css'

export const PAGE_ROWS = 25

/** `param` is in the address, and the key of the value of each row in `facets`. The first option filters nothing. */
export type TableFilter = { param: string; label: string; options: readonly FilterOption[] }
const specOf = (filter: TableFilter): FilterSpec => ({ selects: [filter] })

/** The filter of one table, for the header of its section. It closes the open row, which may leave the table. */
export function TableFilterField({ filter }: { filter: TableFilter }) {
  const { get, change } = useUrlParams()
  return (
    <SelectField
      label={filter.label} options={filter.options} value={readFilters(specOf(filter), { get })[filter.param]}
      onChange={({ target }) => change({ [filter.param]: target.value === filter.options[0].value ? null : target.value, [OFFSET_PARAM]: null, [SELECTED_PARAM]: null }, { mode: 'browser' })}
    />
  )
}

type PagedTableProps = {
  caption: string
  columns: readonly ColumnView[]
  rows: readonly RowView[]
  filter?: TableFilter
  /** Rows open their detail in the DataFrame around. */
  selectable?: boolean
  empty: ReactNode
}

/** A table inside a section whose rows are all in the browser: the filter and the pages only change the address. */
export default function PagedTable({ caption, columns, rows, filter, selectable, empty }: PagedTableProps) {
  const { get, change, changing } = useUrlParams()
  const selection = useSelection()
  const wanted = filter ? readFilters(specOf(filter), { get })[filter.param] : undefined
  const shown = filter && wanted !== filter.options[0].value ? rows.filter(row => row.facets?.values?.[filter.param] === wanted) : rows
  const last = Math.max(0, Math.ceil(shown.length / PAGE_ROWS) - 1) * PAGE_ROWS
  const offset = Math.min(Math.floor(readOffset(get(OFFSET_PARAM)) / PAGE_ROWS) * PAGE_ROWS, last)
  const page = shown.slice(offset, offset + PAGE_ROWS)
  const steps = useMemo<ListSteps>(() => ({ changing, go: changes => change(changes, { mode: 'browser', history: 'push' }), pin: () => () => {} }), [change, changing])

  return (
    <>
      <div className={selectable ? styles.selectable : undefined}>
        <DataTableView
          embedded caption={caption} columns={columns} rows={page} empty={empty}
          selectedKey={selection?.selected} onSelect={selectable ? selection?.select : undefined}
        />
      </div>
      {shown.length > PAGE_ROWS ? (
        <div className={styles.pages}>
          <ListStepsContext value={steps}><Pagination mode="offset" offset={offset} limit={PAGE_ROWS} count={page.length} total={shown.length} /></ListStepsContext>
        </div>
      ) : null}
    </>
  )
}
