# AaharSetu

AaharSetu is a food rescue and redistribution platform. This repository is an npm-workspaces monorepo with a React/Vite frontend, an Express/TypeScript API, and PostgreSQL accessed through Prisma.

## Architecture

```text
frontend/                 React, Vite, TypeScript, Tailwind CSS
  src/                    Public pages, authentication, workspace navigation and styles
backend/                  Express API and server-side modules
  src/config/              Validated runtime environment
  src/routes/              HTTP route modules
  src/lib/                 Backend infrastructure, including Prisma
prisma/                    Prisma schema and migration history
prisma7.config.ts          Prisma CLI configuration
.env                      Local secrets; ignored by Git
```

The frontend uses Vite's `/api` development proxy to reach the backend. The API owns request validation and service logic. Prisma is the relational data-access layer; PostgreSQL 18 stores the platform records, and PostGIS geography columns plus GiST indexes support NGO matching. See [API documentation](docs/API.md) for Phase 04 and Phase 05.

## Planned user roles and capabilities

The schema and access model provide for these roles:

- **Food donors:** restaurants, grocery stores, caterers, and community kitchens can list surplus food, quantities, pickup windows, and handling details.
- **Recipient organizations:** NGOs, shelters, and community groups can discover suitable donations and coordinate claims.
- **Volunteers and delivery partners:** accept pickup or delivery assignments and record handoff status.
- **Platform administrators:** verify organizations, moderate listings, manage access, and review operational and impact reports.

Public registration accepts Donor, NGO, and Delivery Partner. Organizations start as pending review. Admin accounts cannot be registered through the public API; create development-only accounts through the guarded seed command. Role authorization middleware is available for protected routes. Run `npm run verify:donations` against a migrated development database to exercise Phase 04 with temporary fixtures. Phase 05 covers admin review, self-pickup and assigned deliveries, inspection, safety holds, incident reports, handover, distribution, ratings, notifications and analytics.

The relational model includes users, organizations, password credentials, revocable auth sessions, donations, NGO requirements, claims, deliveries, inspections, distributions, reviews, incidents, and notifications. Quantity bounds, positive quantities, review target/rating, and incident context are enforced with PostgreSQL CHECK constraints. Location fields use PostGIS `geography(Point, 4326)` and GiST indexes. Prisma treats these geography fields as unsupported optional values; use parameterized raw SQL for spatial reads/writes.

## Requirements and setup

- Node.js 26 LTS (the current environment uses 26.15.1) and npm 11+
- PostgreSQL 18 with PostGIS

The local `aaharsetu_db` database and dedicated non-superuser role `aaharsetu_app` are configured. Keep PostgreSQL reachable from the Windows host context; restricted command sandboxes may not reach host `localhost`.

In PowerShell from the repository root:

```powershell
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Set `DATABASE_URL` in `.env` to the local PostgreSQL URL for the machine. Never commit `.env` or include its contents in logs, screenshots, or chat.

```powershell
npm run db:validate
npm run db:generate
npm run db:migrate
npm run dev
```

The frontend runs at `http://localhost:5173`; the API listens at `http://localhost:5000`. `GET /api/health` returns HTTP 200 when the API can query PostgreSQL and HTTP 503 when the database is unavailable. It is available directly at `http://localhost:5000/api/health` and through Vite at `http://localhost:5173/api/health`.

Useful checks:

```powershell
npm run typecheck
npm run build
npm run verify:integration
npm run verify:donations
npm run verify:operations
npm run dev:frontend
npm run dev:backend
```

`npm run db:migrate` applies committed migrations without dropping or resetting data. Set a random `JWT_SECRET` of at least 32 bytes in `.env`; the existing local secret is already configured. For development seed accounts only, set a temporary 12–72 byte `DEV_SEED_PASSWORD` in the local environment and run `npm run db:seed` while `NODE_ENV=development`. The seed creates deterministic local Donor, NGO, Delivery Partner, and Admin accounts; never run it against production. The seed password is not printed or committed.

## Identity API

The API starts at port 5000. Auth endpoints and request/response examples are documented in [docs/API.md](docs/API.md). Passwords are hashed with bcrypt cost 12, login and registration are rate limited, access JWTs expire after 15 minutes, and logout revokes the backing database session immediately. Send bearer tokens in the `Authorization` header; keep them in memory in browser clients and never put them in URLs or logs. Login errors do not reveal whether an account exists.

## Phase 05 backend

Run `npm run db:migrate` and `npm run db:generate` before starting the updated server. Use a dedicated migrated development database for verification. The operations suite creates temporary accounts, tests both delivery paths through HTTP, races duplicate requests and removes its fixtures. Run suites sequentially so the analytics tests have a stable baseline.

Admins manually check organization credentials. The assigned collector or an admin must physically inspect the food. A report pauses the entire batch and invalidates codes. Only an admin can release a hold after physical reinspection. Rejection is final. Each accepted claim has its own delivery and one full distribution confirmation. See [operations API](docs/API.md#phase-05-operations) for the handover protocol and metrics. No paid services are required.

## Phase 06 frontend

Start both workspaces with `npm run dev` and open the local Vite URL. The landing page, login and registration live at `/`, `/login` and `/register`. Public registration supports Donor, NGO and Delivery Partner. Existing admins use the same login page. The API role determines the protected overview route under `/dashboard/` (donor, ngo, delivery-partner or admin). The overview shows account and organization details. `/profile` edits the name, phone and image URL. Role-specific workflows are reserved for subsequent phases.

Session tokens stay in React memory for the API session lifetime. Reloading or opening a separate tab requires signing in again. The client checks the profile while visible and on tab return. Logout calls the server revocation endpoint. Keep API authorization checks in place. When hosting the SPA, serve index.html for non-API browser routes and forward /api to Express.

Tailwind theme tokens, responsive layouts and focus styles live in frontend/src/styles.css. The original mark and food rescue illustration are served locally, as are DM Sans and Fraunces. Shared controls live in frontend/src/ui.tsx.

Run `npm run verify:ui` from the repository root against a migrated development database with Chrome installed (or set BROWSER_CHANNEL to msedge for Edge). The script launches temporary Vite and API listeners, checks layouts and WCAG 2.0/2.1 A and AA rules with axe, exercises real authentication and profile requests, and cleans up temporary records. Set UI_SCREENSHOTS to 1 to save local screenshots under ignored frontend/dist. Browser automation does not replace manual assistive technology testing.

## Development milestones

1. **Foundation and identity:** workspace scripts, relational schema, auth endpoints, role permissions, health endpoint, and database connectivity.
2. **Organizations:** verification and organization profile management.
3. **Donation lifecycle:** listings, eligibility details, availability, and allocation (Phase 04).
4. **Matching and logistics:** location-aware matching, claims, pickup windows, and delivery handoffs.
5. **Operations and impact:** notifications, moderation, audit history, and reporting.

## Coding conventions

- Keep TypeScript strict and prefer small modules with one responsibility.
- Keep HTTP route wiring in `backend/src/routes`; move domain behavior into service modules as features are approved.
- Validate environment and request input at system boundaries. Return safe error messages; never expose credentials or raw database errors.
- Keep UI components and page-level orchestration under `frontend/src`; call the API through `/api` rather than embedding backend URLs.
- Treat the Prisma schema and committed migrations as the database contract. Use migrations for schema changes; never reset or drop a database as routine setup.
- Keep secrets in ignored `.env`; put placeholders only in `.env.example`.
- Add tests with feature work and run the affected workspace typecheck/build before committing.
