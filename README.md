# Vesconte Backoffice

Administrative console of Vesconte: data coverage and repair, ticker onboarding,
Prefect operations, customer accounts and audited exceptional access. It is a Next.js
application, separate from the public site, and talks only to `finance-backend`.

## Pages

| Path | Content |
| --- | --- |
| `/` | What needs attention now, last night, coverage, recovery and what waits on an admin |
| `/universe` | Tracked tickers and the newest record known of each domain |
| `/universe/requests` | The registry of requested tickers, with the rejection of a pending one |
| `/universe/onboarding` | Search of the companies that can be added, and the start and follow-up of 1 to 60 of them |
| `/tickers/[symbol]` | One ticker: price and sessions, coverage, identity, timeline, and its five lists of data |
| `/data` | Rows per day, coverage by exchange and session, queues, active tickers with a price, cut histories, domains and duplicates |
| `/data/sources` | The source of each kind of data, its terms, what is on the last resort or missing, and what could replace it (read-only) |
| `/data/entities` | Listings without a company, review queue and sources (read-only) |
| `/data/atlas` | Health and coverage of the weekly map |
| `/data/jobs`, `/data/jobs/[id]` | Repair jobs, who asked for each one and what it covered, and dry runs |
| `/operations` | Health of each pipeline, with its evidence and next step (read-only) |
| `/operations/runs` | The latest Prefect runs, failures and refusals (read-only) |
| `/operations/system` | State of the server, backups, releases, backend contract and configuration (read-only) |
| `/customers`, `/customers/[id]` | Accounts, and the plan, credits and usage of one of them (read-only) |
| `/customers/usage` | Usage of each month, by plan and customer, and what was settled after the month (read-only) |
| `/access/audit` | The audit log of the backend, with the target of each write that was requested (read-only) |
| `/access/admins` | Who has administrative access, until when, and what each role allows (read-only) |
| `/access/ai` | What AIs may reach in the site assistant and through the MCP: a switch for each tool and each kind of data, which counts from the next call |
| `/access/private` | Exceptional access to one private resource, with a mandatory reason |
| `/account` | Your own access, and the only sign-out |
| `/filings`, `/financial-statements`, `/market-metrics`, `/earnings-events`, `/corporate-actions` | The old pages of one ticker |

The old pages are in `app/(admin)/(old)`, with their own sheet, always light. They are not in
the navigation: a tab of `/tickers/[symbol]` links to one when the backend does not serve its
data yet. `lib/ops/redirects.ts` sends the addresses of the pages that are gone to the ones that
took their place, and has the five redirects that replace the old pages, not in use.

## Access and privacy

- Every request uses the user's Clerk session JWT. The backend verifies it, requires
  `backoffice.access` and checks the exact permission of each administrative operation.
  There is no email allowlist, shared secret, service token or local bypass.
- `lib/admin-api/operations.ts` is the closed table of what this app may ask the
  backend: path, accepted query and body, and required permissions of each operation.
  Nothing outside it leaves the server. A new operation is one line there.
  `/api/admin` answers a read only when its line says `browser: true`, because the answer
  goes to the browser as the backend wrote it. Only the `market.*` reads say so. The
  administrative reads are for server pages.
  A write sends the browser only the fields that its line lists in `answer`.
- Browser code uses `lib/admin-api/client.ts`, which calls `/api/admin/<operation>`.
  Server components use `lib/admin-api/server.ts`. Both verify the administrator with
  `GET /v1/admin/me` first and then call the backend without cookies, caching or
  redirects. A 401 is retried once with a fresh token.
- A parameter or body field outside the table is refused with 400. A write must be
  JSON, within its size limit, and come from a page of the same host. A read that the
  browser marks as coming from another site is refused too. `/api` answers
  401 in JSON without a session, never a redirect.
- `useCan()` in the browser and `can()` on the server say whether an operation may be
  offered. They only shape the interface: the backend decides every call.
- Administrative operations are under `/v1/admin/*`. The old pages of one ticker read
  `/v1/tickers/{ticker}/*`, which counts against the market data limits of the
  administrator's own account.
  `/v1/admin/tickers/{ticker}/*` has the same reads without those limits, for
  `/tickers/[symbol]`, and the backend records each one.
- A server page reads through `readState` in `lib/ops/read.ts`, which gives one closed state
  for each reading. `lib/answers/*` checks the answers that several pages use: free text of
  the backend stops there, and what was not read is never an empty list or a zero.
- The backend says what a plan is called and who pays for it. No page compares or lists the names
  of plans, so a new plan needs no change here. `tests/plan-names.test.ts` fails on a new name, and
  says what it cannot see.
- The other files of `lib/ops` hold the rules that several pages share, such as the health
  of a pipeline and the end of a ticker request. Pages read the runs of Prefect with
  `parseRuns`, never with `parsePrefectOverview`: the latter keeps the raw message of a run.
- The backoffice only asks for a dry run of a repair. It never retries a job or deletes rows. The one
  write of prices it can ask for is the restoration of a cut history, by approving the exact plan on the page.
- A refusal shows the reason the backend wrote for statuses 400, 404, 409, 410 and
  422. A rejection refused with 409 has an object instead, and only its known codes pass.
  Every other failure has a fixed message, so no upstream body reaches a page. One 503 code
  is told apart: the registry does not say what a listing is.
- With `PLATFORM_API_ENABLED=false` in the backend the console is unavailable. There is
  no fallback.
- Private resources have no list, search or batch view. `/access/private` opens one
  resource by ID, and the backend records the audit entry before it returns the content.
- Grants are explicit, end on a date or when revoked, and are managed only with the backend's
  audited CLI.

`next.config.ts` sets the security headers. Its content policy covers framing, plugins
and `<base>`, not scripts, styles or connections.

See [administrative admission](docs/admin-admission.md) and
[weekly Atlas administration](docs/atlas-administration.md).

## Environment

Copy `.env.example` to `.env.local`.

| Variable | Use |
| --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk instance, the same one the backend verifies |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | `/sign-in` and `/sign-up` |
| `BACKEND_BASE_URL` | Origin of `finance-backend`, without a path; HTTPS except on loopback |
| `VERCEL_ENV` | Set by Vercel. The environment name in the top bar; without it the bar says it is not known |
| `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` | Optional pair for an origin behind Cloudflare Access; transport only, never a permission |

## Development

Node 20.19 or later, the minimum of the test tools (Vite). The CI uses Node 20.

```bash
npm ci
npm run dev:platform
```

`dev:platform` serves `http://localhost:3101` against the isolated local stack. Start
that stack first with `npm run dev:platform` in the sibling `finance-frontoffice`
checkout. The launcher uses that checkout's Clerk Development keys, checks that they
match the stack and writes no environment file. Access still needs a temporary grant
from the backend CLI. `npm run dev` starts Next.js with your own `.env.local`.

The automated check with real Clerk Development sessions is in `finance-frontoffice`:

```bash
PLATFORM_BACKOFFICE_QA=true npm run qa:platform -- --grep 'expiring explicit administrative grant'
```

## Checks

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

The CI (`.github/workflows/ci.yml`) runs these four on pull requests that are ready for
review and on `main`.

`npm test` runs every `tests/**/*.test.{ts,tsx}` file with Vitest.
`tests/test-discovery.test.ts` fails when a test file is left out, and
`tests/admin-api-route.test.ts` calls every operation of the table through the route.

One more check compares the operation table with the backend contract:

```bash
FINANCE_BACKEND_CONTRACT_PATH=/path/to/finance-backend/docs/api-contract.json npm run test:backend-contract
```

It is not in the CI because the contract is in the private `finance-backend`
repository and the CI has no credential for it. Run it locally after changing
the table. It checks method, path and declared consumer and, when `openapi.json` is
next to the contract, the query parameters. A backend operation that is not in the
table is not an error.

## Deployment

The Vercel project connected to this repository publishes `main` to
`https://backoffice.vesconte.com`. A merge is a production release.
