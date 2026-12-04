# API Contract

The existing frontend calls same-origin `/api/...` endpoints. Keep these paths and response shapes compatible.

| Method and path | Access | Purpose / response |
|---|---|---|
| `GET /api/health` | Public | Service and database health |
| `GET /api/public/overview` | Public | Campus name, destination count, categories, start points, active announcements |
| `GET /api/locations?q=&category=&featured=` | Public | `{ items, total }` search results |
| `GET /api/locations/:slugOrId` | Public | `{ location, routes }` |
| `POST /api/reports` | Public, rate limited | `{ ok, id, message }`; accepts `Idempotency-Key` |
| `POST /api/analytics/event` | Public | `204` for accepted or ignored analytics event |
| `GET /api/admin/auth-status` | Public | Bootstrap/passcode state and timeout |
| `POST /api/admin/bootstrap` | Public, one-time | Creates first super admin; returns bearer token and user |
| `POST /api/admin/login` | Public, rate limited | Creates bearer session |
| `POST /api/admin/logout` | Any admin | Revokes current session |
| `GET /api/admin/me` | Any admin | Current user and timeout |
| `GET /api/admin/dashboard` | Any admin | Locations, reports, announcements, audit timestamp, funnel counts |
| `GET /api/admin/locations/:id` | Any admin | Location and route data |
| `POST /api/admin/locations` | Any admin | Creates location; editor role can save drafts; accepts idempotency key |
| `PUT /api/admin/locations/:id` | Any admin | Updates location and routes; requires integer `expectedVersion`. Saving a live location as `draft` stages changes privately; publishing applies them. |
| `POST /api/admin/locations/:id/deactivate` | Campus admin+ | Deactivates location with audit event |
| `PATCH /api/admin/reports/:id` | Campus admin+ | Updates moderation status and internal note |
| `POST /api/admin/announcements` | Campus admin+ | Creates draft or published announcement |
| `PATCH /api/admin/announcements/:id/expire` | Campus admin+ | Expires announcement |
| `GET /api/admin/audit` | Campus admin+ | Filtered audit events |
| `GET /api/admin/users` | Super admin | Lists tenant staff |
| `POST /api/admin/users` | Super admin | Creates tenant staff account |

Errors currently use `{ error: string }`; malformed requests and unhandled failures also include a stable `code` and correlation ID. Preserve existing frontend message handling.
