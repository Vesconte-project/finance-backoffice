# Administrative admission

`app/layout.tsx` mounts only Clerk, fonts, styles and the saved theme. Administrative pages live in the
`(admin)` route group, which does not change their URLs. Sign-in and the API routes
stay outside that shell.

`app/(admin)/layout.tsx` verifies `GET /v1/admin/me` before it imports the
navigation or renders a page. A session alone never admits anyone:

| Situation | What renders |
| --- | --- |
| `backoffice.access` present | The panel |
| No session | A sign-in offer (`proxy.ts` normally redirects first) |
| 403, or no `backoffice.access` in the permissions | "Administrative access required" and sign-out |
| Malformed or unavailable authorization | "Administrative access is temporarily unavailable" and sign-out |

Layouts can be reused on soft navigation, so this layout is a presentation
boundary, not the security boundary. Pages that load administrative data call
`requireAdminUser`, the API routes call it before anything else, and the backend
checks the exact permission of every operation. React's request cache avoids a second
`/v1/admin/me` read between the layout and the page. No cache outlives the request
or is shared between users.

The same reading gives the permissions. The layout passes the operations they allow
to `AdminPermissionsProvider`, so a page can hide or disable a control with `useCan`.

`tests/admin-shell.test.tsx` renders the real layout for each situation and fails if
a refusal imports the navigation or evaluates a page. `tests/admin-api-route.test.ts`
proves that no operation is reached without admission.
