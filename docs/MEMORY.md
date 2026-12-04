# PROJECT MEMORY

## Current State
- Core Campus Connect API is implemented; hardening and verification are complete for the included source/API flows.

## Completed
- Public directory/search/routes, reports, analytics, admin auth, location management with private draft staging, moderation, announcements, audit, and staff endpoints.
- Added safe API errors, security headers, route validation, live role/status checks, and project context docs.
- `npm run lint`, `npm run build`, and `npm test` passed. Tests use an isolated temporary SQLite database and cover tenant isolation and draft/live versioning.

## In Progress
- Reconcile current API behavior with the bundled PRD and architecture PDFs.

## Important Decisions
- Preserve existing Express/SQLite architecture and frontend `/api/...` contract.
- Treat design prompt as visual guidance, not product requirements.

## Important Constraints
- SQLite and rate limits are single-process; host must persist `data/`.
- Trust proxy count must match the deployment.

## Known Issues
- PRD and architecture PDFs remain to be reviewed; requirements docs are provisional from code/frontend evidence.
- SQLite and current rate limiting are single-process; deployment must use persistent `DATA_DIR` storage.

## Next Actions
- Review PDFs; confirm deployment storage and rate limits for the intended host.

## Important Files
- `server.ts`: HTTP routes and middleware.
- `src/server/auth.ts`: sessions, roles, tenant resolution, audit.
- `src/server/db.ts`: SQLite schema and local seed.
- `src/lib/api.ts`: frontend API contract.
