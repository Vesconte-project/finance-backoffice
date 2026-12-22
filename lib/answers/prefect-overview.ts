import { absent, code, flag, identifier, instant, list, nullable, optional, prefectUrl, row, text, UnavailableAnswer } from './shape'

// GET /v1/admin/ops/prefect/overview. It answers 200 also when Prefect did not, with
// empty lists and a text in `errors`. Here a list that was not read is null, and those
// texts, which can carry the internal address of Prefect, stop.

export type OverviewRun = {
  id: string; name: string; deploymentName: string | null
  stateType: string | null; stateName: string | null
  startTime: string | null; endTime: string | null; url: string | null
  // Undefined on a backend that does not send them yet (C2), here and below.
  outcome?: string | null; refusalCode?: string | null
}
// `message` is free text of the run. It is here for the server to recognise a refusal and
// must never go to the browser: `lib/ops/runs.ts` takes it out.
export type OverviewFailure = OverviewRun & { message: string | null }
export type OverviewRefusal = Pick<OverviewRun, 'id' | 'name' | 'deploymentName' | 'startTime' | 'endTime' | 'url'> & { refusalCode: string | null }
export type LateRun = Pick<OverviewRun, 'id' | 'name' | 'deploymentName' | 'url' | 'outcome'> & { expectedStartTime: string | null }

export type OverviewDeployment = {
  name: string; workPoolName: string | null; hasSchedule: boolean; url: string | null
  lastRunOutcome?: string | null; lastRunRefusalCode?: string | null; lastRunStatus?: string
}
export type WorkPool = { name: string; type: string | null; status: string | null; isPaused: boolean }

export type PrefectOverview = {
  uiUrl: string | null
  generatedAt: string
  deployments: OverviewDeployment[]
  missingDeployments: string[]
  workPools: WorkPool[] | null
  recentRuns: OverviewRun[] | null
  recentFailures: OverviewFailure[] | null
  recentFailuresTruncated?: boolean | null
  recentRefusals?: OverviewRefusal[] | null
  lateRuns?: LateRun[] | null
  lateRunsTruncated?: boolean | null
  lateRunsFrom?: string | null
}

const WHOLE = /^Prefect (?:API|deployments) unavailable/
const LISTS = { workPools: 'Prefect work pools unavailable', recentRuns: 'Prefect recent runs unavailable', recentFailures: 'Prefect recent failures unavailable' }
// Known, and about dates that are not read here, `nextRunAt` and `lastRunAt`: null there does
// not say whether the reading failed. `lastRunStatus` (C2) says it of the last run. The late
// runs say it themselves: `lateRuns` is null.
const ELSEWHERE = /^Prefect (?:scheduled runs unavailable|late runs unavailable|last runs unavailable for some deployments)/
const MISSING = /^Expected Prefect deployment not found: ([a-z0-9_-]+\/[a-z0-9_-]+)$/

export function parsePrefectOverview(payload: unknown): PrefectOverview {
  const answer = row(payload)
  const errors = list(text)(answer.errors)
  // Without the deployments the backend does not even ask for the runs.
  if (errors.some(error => WHOLE.test(error))) throw new UnavailableAnswer('Prefect did not answer the backend.')
  const starts = Object.values(LISTS)
  // After an error that is not known here, no empty list proves anything.
  const doubt = errors.some(error => !ELSEWHERE.test(error) && !MISSING.test(error) && !starts.some(start => error.startsWith(start)))
  const deployments = list(readDeployment)(answer.deployments)
  const read = <T>(name: keyof typeof LISTS, rows: T[]) => {
    // The runs are asked for by deployment, so without any they were not asked for.
    const unasked = name !== 'workPools' && !deployments.length
    return errors.some(error => error.startsWith(LISTS[name])) || (!rows.length && (doubt || unasked)) ? null : rows
  }
  return {
    uiUrl: prefectUrl(answer.uiUrl),
    generatedAt: instant(answer.generatedAt),
    deployments,
    missingDeployments: errors.flatMap(error => MISSING.exec(error)?.[1] ?? []),
    workPools: read('workPools', list(readPool)(answer.workPools)),
    recentRuns: read('recentRuns', list(readRun)(answer.recentRuns)),
    recentFailures: read('recentFailures', list((value): OverviewFailure => ({ ...readRun(value), message: absent(text)(row(value).message) }))(answer.recentFailures)),
    recentFailuresTruncated: optional(nullable(flag))(answer.recentFailuresTruncated),
    recentRefusals: optional(nullable(list(readRefusal)))(answer.recentRefusals),
    lateRuns: optional(nullable(list(readLate)))(answer.lateRuns),
    lateRunsTruncated: optional(nullable(flag))(answer.lateRunsTruncated),
    lateRunsFrom: optional(nullable(instant))(answer.lateRunsFrom),
  }
}

function readIdentity(value: unknown) {
  const run = row(value)
  return { id: identifier(run.id), name: text(run.name), deploymentName: absent(text)(run.deploymentName), url: prefectUrl(run.url) }
}

function readRun(value: unknown): OverviewRun {
  const run = row(value)
  return { ...readIdentity(run), stateType: absent(code)(run.stateType), stateName: absent(code)(run.stateName), startTime: absent(instant)(run.startTime), endTime: absent(instant)(run.endTime),
    outcome: optional(nullable(code))(run.outcome), refusalCode: optional(nullable(code))(run.refusalCode) }
}

function readRefusal(value: unknown): OverviewRefusal {
  const run = row(value)
  return { ...readIdentity(run), startTime: absent(instant)(run.startTime), endTime: absent(instant)(run.endTime), refusalCode: absent(code)(run.refusalCode) }
}

function readLate(value: unknown): LateRun {
  const run = row(value)
  return { ...readIdentity(run), expectedStartTime: absent(instant)(run.expectedStartTime), outcome: optional(nullable(code))(run.outcome) }
}

function readDeployment(value: unknown): OverviewDeployment {
  const deployment = row(value)
  return { name: text(deployment.name), workPoolName: absent(text)(deployment.workPoolName), hasSchedule: flag(deployment.hasSchedule),
    url: prefectUrl(deployment.url), lastRunOutcome: optional(nullable(code))(deployment.lastRunOutcome),
    lastRunRefusalCode: optional(nullable(code))(deployment.lastRunRefusalCode), lastRunStatus: optional(code)(deployment.lastRunStatus) }
}

function readPool(value: unknown): WorkPool {
  const pool = row(value)
  return { name: text(pool.name), type: absent(code)(pool.type), status: absent(code)(pool.status), isPaused: flag(pool.isPaused) }
}
