# Security

- Passwords use Node `scrypt` with random salts; session tokens are random and only their SHA-256 hashes are stored.
- Admin APIs require bearer authentication and a minimum role. Tenant IDs are derived from request host context.
- Login and public report creation use in-memory per-process rate limits. This is suitable only for a single process; multi-instance deployment needs shared rate-limit storage.
- JSON bodies are limited to 256 KiB. Security response headers disable MIME sniffing and framing; API responses are non-cacheable.
- Configure `ADMIN_PASSCODE` only through the host's secret store. The first-run bootstrap is disabled when it is configured.
- Never commit `.env` files or log passwords, tokens, or secret values. `.env.example` contains names and placeholders only.
- Set `TRUST_PROXY_HOPS` to the exact trusted proxy count for the deployment. Default is zero in development and one in production.
- CORS is not enabled because the frontend and API are same-origin. Add a specific allowlist only if deployment separates origins.
- Existing account sessions are rejected when a stored user is suspended or deleted, and current database roles apply to each request.
- Use HTTPS in deployment. The archive includes the PRD and architecture PDFs; no separate security PDF was present.
