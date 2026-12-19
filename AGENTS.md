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

## Conventions

- Use strict TypeScript, ESM imports, and explicit module boundaries.
- Keep Express routes thin. Put domain behavior in service modules when features are introduced.
- Validate environment variables at startup and untrusted request data before use.
- Keep API errors safe for clients. Never return stack traces, SQL details, connection strings, passwords, or tokens.
- Use the Prisma schema and reviewed SQL migrations as the database contract. Preserve existing rows; never run destructive resets unless explicitly authorized.
- Keep React components focused. Prefer feature folders when workflows are added; do not create abstractions without a concrete use.
- Do not implement product workflows until requested. The present app shell and health endpoint are infrastructure only.
- Keep `.env` and generated Prisma Client output out of Git. Put placeholders only in `.env.example`.
