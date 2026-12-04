# Database

SQLite file: `data/campus_connect.db` (created at startup). WAL and foreign keys are enabled. The first-run seed is wrapped in a transaction and creates a local main campus.

## Tables

- `tenants`: campus identity and primary domain.
- `admin_users`, `admin_sessions`: tenant staff, role, password hash/salt, and hashed bearer session token.
- `categories`, `starting_points`: campus directory taxonomy and route origins.
- `locations`, `routes`: destination records, optimistic live version, private staged draft JSON/version metadata, and route directions.
- `issue_reports`: public submissions and staff moderation state.
- `announcements`: dated public notices.
- `audit_events`: staff activity history.
- `idempotency_keys`: stored responses for repeat-safe writes.
- `analytics_events`: allowlisted usage events.

Existing uniqueness constraints cover tenant+email, category slug, location slug/code, and route per location/start point. Existing indexes support location status/category, route lookup, report status, and descending audit history. Add migrations before changing an already deployed schema; `CREATE TABLE IF NOT EXISTS` does not alter existing tables.

Startup performs additive migrations for `pending_changes_json`, `draft_version`, `draft_updated_at`, and `draft_updated_by` on older `locations` tables. Staged fields and routes are returned only to authenticated admin endpoints; public queries omit these columns. Publishing applies the staged data to the live columns and clears draft metadata in the same SQLite transaction.
