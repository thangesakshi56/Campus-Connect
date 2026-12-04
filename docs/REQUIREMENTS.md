# Backend Requirements

The following requirements are visible in the included frontend and current backend. They are provisional until checked against the bundled PRD PDF.

| ID | Description | Source | Priority | Backend impact | Status |
|---|---|---|---|---|---|
| REQ-001 | Show public campus overview, categories, starting points, and active announcements. | `src/lib/api.ts`, `server.ts` | High | Tenant scoped overview endpoint | Implemented |
| REQ-002 | Search and filter published or temporarily restricted destinations. | Frontend API and pages | High | Search endpoint with category and featured filters | Implemented |
| REQ-003 | Show destination details and verified directions from campus starting points. | Frontend API and pages | High | Destination and route reads | Implemented |
| REQ-004 | Accept moderated issue reports with validation, duplicate protection, rate limits, and idempotency. | Report form and `server.ts` | High | Public report create; admin review | Implemented |
| REQ-005 | Allow staff first-run setup, login, logout, and session identity. | Admin login UI and `server.ts` | High | Bootstrap and bearer session endpoints | Implemented |
| REQ-006 | Let authorized staff create, update, privately stage drafts, publish, restrict, and deactivate locations with version conflict checks. | Location editor and `server.ts` | High | Role checks, staged/live data, route validation, transaction, audit | Implemented |
| REQ-007 | Let campus admins manage report status and announcements. | Admin dashboard and `server.ts` | High | Admin mutation endpoints | Implemented |
| REQ-008 | Let super admins view and create staff accounts. | Admin dashboard and `server.ts` | Medium | Role protected user endpoints | Implemented |
| REQ-009 | Provide audit history and usage funnel summaries to staff. | Admin pages and `server.ts` | Medium | Audit and analytics reads/writes | Implemented |
| REQ-010 | Preserve frontend response shapes and same-origin `/api/...` paths. | `src/lib/api.ts` | High | API compatibility | Implemented |
