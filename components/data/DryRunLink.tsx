'use client'

import { startTransition } from 'react'
import { useCan } from '@/components/admin/AdminPermissions'
import Button, { type ButtonVariant } from '@/components/ui/Button'
import LinkButton from '@/components/ui/LinkButton'
import { usePanel } from '@/components/ui/panel-context'
import { DRY_RUN_FIELDS, dryRunHref, type DryRunValues } from '@/lib/data/dry-run'
import { useUrlParams } from '@/lib/ui/use-url-params'
import styles from './Data.module.css'

// The table of operations stays on the server. A test keeps the two equal.
export const DRY_RUN_PERMISSION = 'POST /v1/admin/analyst/data-ops/rebuild-jobs'

const Refused = ({ variant, children }: { variant?: ButtonVariant; children: string }) =>
  <div className={styles.refused}><Button variant={variant} disabled>{children}</Button><code>{DRY_RUN_PERMISSION}</code></div>

type DryRunLinkProps = { values: Partial<DryRunValues>; /** The job the values come from. */ job?: string; variant?: ButtonVariant; children?: string }

/** Opens the form of a dry run with these values filled in. Without the permission it says which one. */
export default function DryRunLink({ values, job, variant = 'primary', children = 'Dry run repair' }: DryRunLinkProps) {
  if (useCan()('data-ops.jobs.create')) return <LinkButton variant={variant} href={dryRunHref(values, job)}>{children}</LinkButton>
  return <Refused variant={variant}>{children}</Refused>
}

type DryRunButtonProps = { /** A job of the list, to copy its settings. Empty without it. */ job?: string; /** In the toolbar the list says the permission below. */ bare?: boolean; children?: string }

/** The same inside the list of jobs, which is not read again for it. */
export function DryRunButton({ job, bare, children = 'New dry run' }: DryRunButtonProps) {
  const allowed = useCan()('data-ops.jobs.create'), panel = usePanel()
  const { change } = useUrlParams()
  if (!allowed) return bare ? <Button disabled>{children}</Button> : <Refused>{children}</Refused>
  // Together, so that the form never opens with the values of the one before.
  return (
    <Button onClick={() => startTransition(() => {
      change({ ...Object.fromEntries(DRY_RUN_FIELDS.map(name => [name, null])), job: job ?? null }, { mode: 'browser' })
      panel?.openView('new')
    })}>{children}</Button>
  )
}
