# AaharSetu engineering guide

## Repository layout

- `frontend/`: React, Vite, TypeScript, and Tailwind CSS browser app.
- `backend/`: Express and TypeScript API, with configuration, routes, and database infrastructure in separate modules.
- `prisma/`: PostgreSQL data contract and migrations. The CLI config is `prisma7.config.ts`.
- `.env`: local-only settings; never read into logs or commit.

## Commands

- `npm run dev`: run frontend and backend together.
- `npm run dev:frontend` / `npm run dev:backend`: run one workspace.
- `npm run typecheck`: typecheck both workspaces.
- `npm run build`: build both workspaces.
- `npm run db:validate` / `npm run db:generate`: validate the schema and generate Prisma Client.

- `npm run verify:integration`, `npm run verify:donations`, `npm run verify:operations`, `npm run verify:ui`: real API workflows and browser checks.
- `npm run verify:production`: built SPA, headers and offline fallback check after a build.

- Run `npm run verify:passwords` with loopback SMTP only. Never log recovery links or secrets. Obtain approval before configuring external email services.

## Conventions

- Use strict TypeScript, ESM imports, and explicit module boundaries.
- Keep Express routes thin. Put domain behavior in service modules when features are introduced.
- Validate environment variables at startup and untrusted request data before use.
- Keep API errors safe for clients. Never return stack traces, SQL details, connection strings, passwords, or tokens.
- Use the Prisma schema and reviewed SQL migrations as the database contract. Preserve existing rows; never run destructive resets unless explicitly authorized.
- Keep React components focused. Prefer feature folders when workflows are added; do not create abstractions without a concrete use.
- Preserve four-role authorization and server-side organization verification. Check claim and donation ownership again in each transaction.
- Browser requests use same-origin HttpOnly cookies with X-AaharSetu and X-Account. Keep secrets and proofs out of local storage, service workers and logs.
- Never replace physical inspection with date or declaration checks. Keep allocation locks and duplicate protection in PostgreSQL.
- Run Windows-host integration suites sequentially against a migrated development database. Never run fixtures or the development seed on production.
- Serve the production SPA and API together. See docs/DEPLOYMENT.md before any release. Do not push, provision or deploy without approval.
- Keep `.env` and generated Prisma Client output out of Git. Put placeholders only in `.env.example`.
