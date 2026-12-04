# Decisions

## DEC-001

Decision: Keep the existing single-process Express + SQLite architecture and current `/api/...` paths.
Why: The included app already implements the frontend contract and local seeded dataset; a rewrite would add risk without a verified requirement.
Alternatives considered: Replacing the API or database while reconstructing from the UI.
Impact: Continue hardening existing flows; confirm scalability/deployment choices against the bundled architecture PDF before production deployment.
Date: 2026-12-04

## DEC-004

Decision: Store proposed changes to an already public location in private draft columns until an authorized publish request applies them.
Why: The location editor explicitly promises that saving a draft leaves the public version unchanged. The existing single-row update violated that behavior.
Alternatives considered: Mutating the public row on draft save, or building a general-purpose revision system.
Impact: Added four nullable `locations` columns with additive startup migration. Admin APIs expose the staged view; public APIs continue returning live fields. Draft and live versions are tracked separately.
Date: 2026-12-04

## DEC-003

Decision: Use Node's built-in TypeScript stripping for the dev/start scripts and require Node.js 22.12+.
Why: It starts the current server reliably on the supplied Windows environment and avoids a runtime loader dependency. Vite 8 also requires a modern Node runtime.
Alternatives considered: Keep `tsx`; its loader failed here while calling the OS user lookup, even though direct Node TypeScript execution worked.
Impact: The documented local runtime minimum is Node.js 22.12.
Date: 2026-12-04

## DEC-002

Decision: Treat `design/prompt.txt` as a screen-design request, not as the product requirements source.
Why: The ZIP includes separate PRD and architecture PDFs, and the prompt text only asks for screens matching supplied designs.
Alternatives considered: Using that prompt as backend requirements.
Impact: Backend requirements in `REQUIREMENTS.md` are marked provisional pending PRD review.
Date: 2026-12-04
