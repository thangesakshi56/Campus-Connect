# Testing

Run `npm run lint`, `npm run build`, and `npm test`. The integration test starts an isolated local server with a legacy SQLite schema and covers additive migration, public reads, tenant isolation, malformed requests, report/location idempotency, bootstrap/login/logout, role denial, private draft publication, stale-version conflicts, route validation, and announcement date validation.

The API smoke checks use the same-origin paths called by the frontend. The PRD PDFs were not available to the local text extraction tools during this implementation session, so requirements reconciliation remains open.
