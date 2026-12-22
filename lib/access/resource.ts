import { AdminRequestError } from '../admin-api/client'
import type { OperationInput } from '../admin-api/operations'
import { oneOf, row, text } from '../answers/shape'

// One private resource, by its id. The backend records the decision before it looks for the
// content, so each answer below also says what is known about that record.

type Body = OperationInput<'resource-access'>['body']
export type ResourceType = Body['resource_type']
export const RESOURCE_TYPES: Record<ResourceType, string> = {
  ai_run: 'AI run', research_job: 'Research job', research_artifact: 'Research artifact', research_experiment: 'Research experiment', experiment_artifact: 'Experiment artifact',
}
const WITH_UUID: readonly string[] = ['ai_run', 'research_job', 'research_artifact']
export const usesUuid = (type: string): boolean => WITH_UUID.includes(type)
export const REASON_LIMIT = 500

export type Draft = { type: string; id: string; reason: string }
export type DraftErrors = Partial<Record<keyof Draft, string>>

/** What is wrong with the form, or the exact body to send. */
export function readDraft({ type, id, reason }: Draft): { errors: DraftErrors } | { body: Body } {
  const errors: DraftErrors = {}, name = id.trim(), why = reason.trim()
  if (!Object.hasOwn(RESOURCE_TYPES, type)) errors.type = 'Choose a type.'
  if (!name) errors.id = 'Write the id.'
  else if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(name)) errors.id = 'Use letters, digits, and _ . : - only.'
  else if (name.length > 128) errors.id = 'Use 128 characters or fewer.'
  else if (usesUuid(type) && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(name)) errors.id = 'This type uses a UUID.'
  if (!why) errors.reason = 'Write a reason.'
  else if (why.length > REASON_LIMIT) errors.reason = `Use ${REASON_LIMIT} characters or fewer.`
  return Object.keys(errors).length ? { errors } : { body: { resource_type: type as ResourceType, resource_id: name, reason: why } }
}

export type Opened = { type: ResourceType; id: string; auditId: string | null } & ({ kind: 'data'; data: string } | { kind: 'file'; file: Blob; name: string | null })

/** The type that was asked for decides: an artifact can be JSON and is still a file. Throws what it cannot read. */
export async function readOpened({ resource_type: type, resource_id: id }: Body, response: Response): Promise<Opened> {
  const header = response.headers.get('X-Audit-Id')
  if (type === 'research_artifact') return { kind: 'file', type, id, auditId: header, file: await response.blob(), name: fileName(response.headers.get('Content-Disposition')) }
  const answer = row(await response.json())
  oneOf(type)(answer.resource_type)
  if (answer.data === undefined) throw new Error('The answer has no content.')
  return { kind: 'data', type, id: text(answer.resource_id), auditId: typeof answer.audit_id === 'string' && answer.audit_id ? answer.audit_id : header, data: JSON.stringify(answer.data, null, 2) }
}

export function fileName(disposition: string | null): string | null {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? '')?.[1]
  if (encoded) try { return decodeURIComponent(encoded.trim()) } catch { /* the plain name, then */ }
  return /filename="([^"]+)"/i.exec(disposition ?? '')?.[1] ?? /filename=([^;"\s]+)/i.exec(disposition ?? '')?.[1] ?? null
}

export const fileSize = (bytes: number): string => bytes < 1000 ? `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}` : bytes < 1e6 ? `${(bytes / 1000).toFixed(1)} kB` : `${(bytes / 1e6).toFixed(1)} MB`

export type Refusal =
  | { kind: 'fields'; errors: DraftErrors }
  | { kind: 'wait'; seconds: number | null }
  | { kind: 'message'; tone: 'empty' | 'warning' | 'error'; label: string; title: string; description?: string }

const message = (tone: 'empty' | 'warning' | 'error', label: string, title: string, description?: string): Refusal => ({ kind: 'message', tone, label, title, description })

const RECORDED = 'The attempt was recorded.'
const MAYBE_RECORDED = "We don't know if the attempt was recorded."
/** The answer was lost: nobody knows, and it is not sent again. */
export const NOT_KNOWN = message('error', 'Not known', "We don't know if access was recorded", 'Try again only if you still need it.')
export const NOT_READ = message('error', 'Unreadable', 'The answer could not be read', 'Access was recorded.')
/** The text of lib/admin-api/http.ts for a request that never left the backoffice. */
const ORIGIN_REFUSED = 'The request did not come from this backoffice.'
const FIELDS = { resource_type: 'type', resource_id: 'id', reason: 'reason' } as const

export function readRefusal(failure: unknown): Refusal {
  if (!(failure instanceof AdminRequestError)) return NOT_KNOWN
  const { statusCode: status, state, message: said } = failure
  if (state === 'unauthorized') return message('warning', 'Session ended', 'Sign in again', 'Your session ended.')
  // The admission to the backoffice can refuse too, before the backend hears of the resource. Its
  // answer is the same, so a 403 does not prove that there is a record.
  if (status === 403) return message('warning', 'No permission', "You can't open this resource", said === ORIGIN_REFUSED ? undefined : MAYBE_RECORDED)
  // The same status without this text is a backend that does not have the route.
  if (status === 404) return said === 'Resource not found' ? message('empty', 'Not found', 'Resource not found', `No resource of this type has this id. ${RECORDED}`)
    : message('empty', 'Not available', 'Not on this backend yet', 'This backend does not serve this page.')
  if (status === 410) return message('empty', 'Expired', 'This content has expired', RECORDED)
  if (status === 429) return { kind: 'wait', seconds: failure.retryAfter }
  if (status === 503) return message('error', 'Unavailable', 'Could not be opened', MAYBE_RECORDED)
  if (state !== 'invalid') return NOT_KNOWN
  const [, name, rest] = /^(resource_type|resource_id|reason) (.+)$/.exec(said) ?? []
  if (name) return { kind: 'fields', errors: { [FIELDS[name as keyof typeof FIELDS]]: rest[0].toUpperCase() + rest.slice(1) } }
  return message('warning', 'Not valid', 'This request was refused', said)
}
