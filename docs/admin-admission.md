# Administrative admission

`app/layout.tsx` mounts only Clerk, fonts, styles and the saved theme. Administrative pages live in the
`(admin)` route group, which does not change their URLs. Sign-in and the API routes
stay outside that shell. An address without a page is also administrative: it asks for
admission before it answers that nothing is there.

`app/(admin)/layout.tsx` verifies `GET /v1/admin/me` before it imports the
navigation or renders a page. The server's import is not enough to keep the navigation out
of what a refused person downloads, so `components/shell/LazyShell.tsx` imports the shell
again in the browser. A session alone never admits anyone:

| Situation | What renders |
| --- | --- |
| `backoffice.access` present | The panel |
| No session | A sign-in offer (`proxy.ts` normally redirects first) |
| 403, or no `backoffice.access` in the permissions | "Administrative access required" and sign-out |
| Malformed or unavailable authorization, or a 401 for a live session | "Administrative access is temporarily unavailable" and sign-out |

Layouts can be reused on soft navigation, so this layout is a presentation
boundary, not the security boundary. Pages that load administrative data call
`requireAdminUser`, the API routes call it before anything else, and the backend
checks the exact permission of every operation. React's request cache avoids a second
`/v1/admin/me` read between the layout and the page. No cache outlives the request
or is shared between users.

When the backend refuses a person who is already inside, the next page shows the error screen of
the shell, without data. "Try again" renders the layout too, so it leads to the screens above.

The same reading gives the permissions. The layout passes the operations they allow
to `AdminPermissionsProvider`, so a page can hide or disable a control with `useCan`.

After admission the shell reads its counters (`lib/ops/shell-readings.ts`) without holding
the page, on a visit or on a refresh. It asks only for what the permissions allow and stops
waiting after 8 seconds. A counter that was not read is absent, and the status bar says which
source is missing.

`tests/admin-shell.test.tsx` renders the real layout for each situation and fails if
a refusal imports the navigation or evaluates a page. `tests/ui/access-graph.test.ts`
follows the imports of the layout and fails if the browser gets the navigation with it.
`tests/ui/admin-layout.test.tsx` renders the layout with real permissions and fails if a page
waits for the counters. `tests/admin-api-route.test.ts` proves that no operation is
reached without admission.
