import DataTableView, { type DataTableViewProps } from './DataTableView'
import { toColumnViews, toRowViews, type TableData } from './table-view'

export type { Column, HideBelow, PhoneSlot } from './table-view'
export type { TableGroup } from '@/lib/ui/table'

type DataTableProps<Row> = TableData<Row> & Omit<DataTableViewProps, 'columns' | 'rows' | 'allRows' | 'groups'>

/**
 * A real table. It works from a server component; `onSelect` and `onSort` can only come
 * from a client one. A list page uses ListPage, which adds the toolbar, the panel and
 * the address.
 */
export default function DataTable<Row>({ columns, rows, rowKey, rowHref, groups, groupOf, ...view }: DataTableProps<Row>) {
  return <DataTableView {...view} groups={groups} columns={toColumnViews(columns)} rows={toRowViews({ columns, rows, rowKey, rowHref, groupOf })} />
}
