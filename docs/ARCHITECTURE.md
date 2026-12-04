# Architecture

## Runtime

The React/Vite frontend and Express API share one Node process. In development Express mounts Vite middleware. In production Express serves `dist`. SQLite is opened locally from `data/campus_connect.db` in WAL mode with foreign keys enabled.

## Request flow

```text
Frontend → Express middleware → API route → SQLite query/transaction → JSON response
```

`src/server/auth.ts` resolves host-based tenant context, hashes passwords and session tokens, enforces bearer sessions and role levels, rate limits selected public actions, and writes audit events. `src/server/db.ts` creates schema and seeds the local campus dataset.

The current implementation keeps route, service, and persistence work in `server.ts`; do not split layers without a concrete need. No external storage, queue, cache, payment, or notification service is present in the included code. The `design/prompt.txt` is a visual design instruction, not the product requirements source.
