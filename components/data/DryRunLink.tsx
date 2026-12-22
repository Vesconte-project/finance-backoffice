'use client'

import { useCan } from '@/components/admin/AdminPermissions'
import Button from '@/components/ui/Button'
import LinkButton from '@/components/ui/LinkButton'
import styles from './Data.module.css'

// The table of operations stays on the server. A test keeps the two equal.
const PERMISSION = 'POST /v1/admin/analyst/data-ops/rebuild-jobs'

/** Opens the form of a dry run with these values filled in. Without the permission it says which one. */
export default function DryRunLink({ values, children = 'Dry run repair' }: { values: Record<string, string>; children?: string }) {
  if (useCan()('data-ops.jobs.create')) return <LinkButton variant="primary" href={`/data/jobs?${new URLSearchParams({ new: '1', ...values })}`}>{children}</LinkButton>
  return <div className={styles.refused}><Button variant="primary" disabled>{children}</Button><code>{PERMISSION}</code></div>
}
