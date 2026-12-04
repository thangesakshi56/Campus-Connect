# Project Context

Campus Connect is a campus destination directory with searchable locations, walking directions, issue reporting, and a staff content portal. The included app is React + TypeScript served by Express on Node.js 22.12+; SQLite (`better-sqlite3`) stores tenant, directory, route, report, announcement, staff, session, analytics, and audit data.

The backend currently runs in the same process as Vite in development and serves the Vite build in production. Admin access uses first-run bootstrap or an optional environment passcode, hashed bearer sessions, and role levels. Data is scoped to a tenant resolved from the request host, with a seeded `main-campus` tenant for local use.

Current status: core public and admin API flows are implemented. This context is derived from the included source and frontend; the bundled PRD and architecture PDFs still need a full review before production sign-off. Current phase: backend hardening, documentation, and verification.
