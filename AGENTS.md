# Agent Runbook

## Governança (desde 28/11/2026)

The Company OS preflight, its pinned bootstrap, and Airtable governance have
been retired. Use Linear issues and Francisco's requests as the sources of work.
Plans and architecture are in [Agents OS on Notion](https://app.notion.com/p/4268c18836c881c0b3bcdf755dc13ff0).

Merges to `main`, production operations, credential changes, and spending remain
with Francisco unless he explicitly delegates them. The rest of this file applies.

This project is a Clerk-protected Next.js backoffice. Local debugging requires Clerk Development sessions and backend administrative grants.

## Local Browser Debugging

Start the isolated synthetic development profile with matching Clerk inputs. The local
stack of the sibling `finance-frontoffice` checkout must already be running
(`npm run dev:platform` there):

```bash
npm run dev:platform
```

It serves `http://localhost:3101`, the only origin the stack authorizes for the
backoffice. There is no local or production authentication bypass.

## agent-browser

Use `agent-browser` to verify pages visually and inspect rendered content.

Install once if missing:

```bash
npm install -g agent-browser
agent-browser install
```

On Linux, if Chrome fails with missing shared libraries, run:

```bash
agent-browser install --with-deps
```

Basic verification flow for the Data tab:

```bash
agent-browser open 'http://localhost:3101/data?exchange=mic:XNYS'
agent-browser wait --load networkidle
agent-browser screenshot --full
agent-browser snapshot -i
```

Some data-ops pages keep slow diagnostic requests open. If `networkidle` waits too long, use a fixed wait and inspect the page:

```bash
agent-browser wait 5000
agent-browser screenshot --full
agent-browser snapshot -i
```

Check for framework errors:

```bash
agent-browser eval 'document.querySelector("[data-nextjs-dialog], .vite-error-overlay, #webpack-dev-server-client-overlay") ? "ERROR_OVERLAY" : "OK"'
agent-browser eval 'document.body.innerText.trim().length > 0 ? "HAS_CONTENT" : "BLANK"'
```

Close the browser when finished:

```bash
agent-browser close
```

## Backend Connectivity Checks

Use `BACKEND_BASE_URL` e uma sessão Clerk Development com grant administrativo
explícito. Não há service token, allowlist, segredo partilhado ou bypass local.
Nunca colocar credenciais em argv ou ficheiros versionados. Verificar operações
canónicas `/v1/admin/*` apenas no perfil local sintético.

## Data Ops Contract

The `/data` page reads these operations. Each one has its own state on the page:

- `GET /v1/admin/data-control/quality`, where each section also fails alone
- `GET /v1/admin/data-control/domains`
- `GET /v1/admin/data-control/coverage`
- `GET /v1/admin/analyst/data-ops/duplicates`, only after a click

`/data/sources` reads `GET /v1/admin/data-control/sources`. Its names and sentences are the
register's, which finance-data-ops writes: never copy one into the code or into a test. A part
that was not read says so, and never makes a kind of data missing or a use of it allowed.

`/data/entities` reads `GET /v1/admin/analyst/entity-layer/*` and `/data/atlas` reads the
weekly map. `/data/jobs` and `/data/jobs/[id]` read
`GET /v1/admin/analyst/data-ops/rebuild-jobs`. A repair is only offered as a dry run, by the
form of `/data/jobs?new=1`, which any page can link to with `domain`, `target`, `ticker`,
`region`, `from` and `to`, or with the `job` to copy. It is sent once to
`POST /v1/admin/analyst/data-ops/rebuild-jobs`, after a confirmation. The backend refuses
every repair of `macro` and `release-calendar` with 410, so no page offers them.

A cut history is restored only by a decision on `/data`, sent once to
`POST /v1/admin/analyst/data-ops/history-restorations` with the digest of the plan that was on
the screen. Only `restored` in `history_cuts` says that the prices are back: `completed` does not,
and a rejection is a job stored as `completed`, so read `decision` before the state of a job. An
answer that was lost is not known and is never sent again.

The error of a job is free text. The list sends the browser only the one of the open job.

There is intentionally no fallback to `/v1/admin/analyst/data-ops/health` or
`/v1/admin/analyst/data-ops/inventory`. What was not read says why and never becomes a zero.
Do not commit mock fallback behavior into the app.

## Before Finishing

Run:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

`npm test` discovers every file under `tests/`; never list test files by hand. After
changing `lib/admin-api/operations.ts`, also run the backend contract check described
in `README.md`: it needs a `finance-backend` checkout, so the CI does not run it and
nothing else notices a wrong path.

If a dev server was started for verification, leave it running only when the user needs it. Otherwise stop it cleanly.

## Deliver and stop

An execution ends when its delivery is recorded, not when the change reaches
production (ENG-248, package P0).

- Once the PR is open and CI has started, write the next action in the PR, then
  end the execution. Another agent resumes the same PR later.
- The PR that completes an issue says `Fixes ENG-123` and its merge closes the
  issue; earlier PRs say `Related to`. New findings are new linked issues, never
  comments on an existing one. Never reopen a Done issue. Done means merged, not
  installed.
- Do not wait for merges, approvals, reviews, installation or deployment windows.
  Leave no background command, watcher or sleep loop polling for them.
- Wait for CI only while it may still require your own fixes, for at most two fix
  rounds. Wait with one blocking call that returns when the runs finish (on the
  workspace station, `vesconte ci wait --pr <n>`), never with your own sleep or
  polling loops. If a third round would be needed, hand off with the failing
  checks and your diagnosis, and stop.
- This repository deploys through the GitHub-connected
  Vercel project, not the self-host release engine. A merge to main is not
  verified until the Vercel production deployment for that commit succeeded.
- Never copy deployment hours or windows into instructions, PRs or issues as rules.
  The installed gate policy in finance-infra is their only source.
