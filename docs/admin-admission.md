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
`requireAdminUser`, API routes run inside `withAdminRoute`, and the backend checks
the exact permission of every operation. React's request cache avoids a second
`/v1/admin/me` read between the layout and the page. No cache outlives the request
or is shared between users.

`tests/admin-shell.test.tsx` renders the real layout for each situation and fails if
a refusal imports the navigation or evaluates a page. `tests/api-routes.test.ts`
proves that no API route reaches its operation without admission.
