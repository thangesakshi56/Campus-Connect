# Campus Connect

Campus destination directory with search, walking directions, issue reporting, and an administrator portal.

## Requirements

- Node.js 22.12 or newer
- npm

## Run locally

```bash
npm install
cp .env.example .env
npm run dev
```

On Windows PowerShell, use `Copy-Item .env.example .env` for the second command. The server listens on port 3000 unless `PORT` is set. It creates `data/campus_connect.db` and seeds the local sample campus on first launch. Open `http://localhost:3000`.

On first admin visit, create the initial staff account. Alternatively configure `ADMIN_PASSCODE` in the local environment or deployment secret store.

## Build and start

```bash
npm run build
npm start
```

Production mode serves the built frontend and API from the same Express process. Set `NODE_ENV=production`, `PORT`, and (when behind a proxy) `TRUST_PROXY_HOPS` to match the hosting setup. Keep the `data` directory on persistent storage and back it up.

## Checks

```bash
npm run lint
npm run build
npm test
```

tint : The term 'tint' is not recognized as the name 
of a cmdlet, function, script file, or operable       
program. Check the spelling of the name, or if a      
path was included, verify that the path is correct    
and try again.
At line:1 char:1
+ tint
+ ~~~~
    + CategoryInfo          : ObjectNotFound: (tint:  
   String) [], CommandNotFoundException
    + FullyQualifiedErrorId : CommandNotFoundExcepti  
   on

PS C:\Users\Student\Documents\Codex\2026-12-04\files-pasted-by-the-user-backend\outputs\campus-connect>     
## Project notes

- API contract and backend context: [`docs/`](docs/)
- Health check: `GET /api/health`
- SQLite uses a single-process deployment model; the current rate limiter is also process-local.
- The requirements captured in `docs/REQUIREMENTS.md` are provisional until reconciled with the included PRD and architecture PDFs.
