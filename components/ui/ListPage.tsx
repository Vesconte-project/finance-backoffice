import type { ReactNode } from 'react'
import type { RowFacets } from '@/lib/ui/filters'
import ListFrame, { type ListFrameProps } from './ListFrame'
import { toColumnViews, toRowViews, type TableData } from './table-view'

type ListPageProps<Row> = TableData<Row> & Omit<ListFrameProps, 'columns' | 'rows' | 'groups' | 'panels' | 'empty'> & {
  /** What the row offers to `filters` and to the search. Only for mode "browser". */
  facets?: (row: Row) => RowFacets
  /** The SidePanel of a row. Without it, a row with `rowHref` opens its page. */
  panel?: (row: Row) => ReactNode
  /** A PromptPanel that says what was read. An active filter without a match has its own. */
  empty: ReactNode
}

/**
 * Every list of the backoffice: toolbar, notices, table, pages and detail, with filters,
 * order and selection in the URL. It works from a server component.
 */
export default function ListPage<Row>({ columns, rows, rowKey, rowHref, groups, groupOf, facets, panel, ...frame }: ListPageProps<Row>) {
  return (
    <ListFrame
      {...frame}
      groups={groups}
      columns={toColumnViews(columns)}
      rows={toRowViews({ columns, rows, rowKey, rowHref, groupOf }, facets)}
      panels={panel ? Object.fromEntries(rows.map(row => [rowKey(row), panel(row)])) : undefined}
    />
  )
}
