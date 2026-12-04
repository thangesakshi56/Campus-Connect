# Deployment

## Local

Install Node.js 22.12 or newer, run `npm install`, copy `.env.example` to `.env`, then run `npm run dev`. The server initializes SQLite at `DATA_DIR/campus_connect.db` (`DATA_DIR` defaults to `./data`) and listens on `PORT` (default 3000). The scripts use Node's built-in TypeScript type stripping.

## Production

Set `NODE_ENV=production`, build with `npm run build`, and start with `npm start`. Set `PORT`, `DATA_DIR`, and `TRUST_PROXY_HOPS` for the host. Store `ADMIN_PASSCODE` in the platform secret manager only if the institution uses the shared-passcode login path. Persist the `DATA_DIR` directory or supply durable SQLite storage; back it up. The current in-memory rate limit and SQLite single-process design are not suitable for multi-instance deployment without additional shared infrastructure.

Health endpoint: `GET /api/health` (checks the database). Use HTTPS and platform monitoring/log collection.
