# Changelog

## 2026-12-04

- Added backend context and API documentation based on the supplied project files.
- Added security headers, configurable trusted proxy count, database-aware health check, API JSON 404s, and centralized safe request-error handling.
- Tightened search filters, route validation, destination report ownership, idempotency key length, and announcement date validation.
- Revalidate stored admin status and role on each request; bound in-memory rate-limit storage.
- Added an isolated HTTP integration test and configurable `DATA_DIR`; aligned the runtime scripts with Node.js built-in TypeScript support.
- Stage edits to live locations privately until publish; preserve live content/version metadata and prevent public API exposure of draft fields.
- Expanded integration coverage for tenant isolation, draft publication, and stale-version conflicts.
- Require `expectedVersion` on location updates to prevent silent lost updates.
