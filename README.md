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

## User roles and capabilities

The schema and access model provide for these roles:

- **Food donors:** restaurants, grocery stores, caterers, and community kitchens can list surplus food, quantities, pickup windows, and handling details.
- **Recipient organizations:** NGOs, shelters, and community groups can discover suitable donations and coordinate claims.
- **Volunteers and delivery partners:** accept pickup or delivery assignments and record handoff status.
- **Platform administrators:** verify organizations, moderate listings, manage access, and review operational and impact reports.

Public registration accepts Donor, NGO, and Delivery Partner. Organizations start as pending review. Admin accounts cannot be registered through the public API; create development-only accounts through the guarded seed command. Role authorization middleware is available for protected routes. Run `npm run verify:donations` against a migrated development database to exercise Phase 04 with temporary fixtures. Phase 05 covers admin review, self-pickup and assigned deliveries, inspection, safety holds, incident reports, handover, distribution, ratings, notifications and analytics.

The relational model includes users, organizations, password credentials, revocable auth sessions, donations, NGO requirements, claims, deliveries, inspections, distributions, reviews, incidents, and notifications. Quantity bounds, positive quantities, review target/rating, and incident context are enforced with PostgreSQL CHECK constraints. Location fields use PostGIS `geography(Point, 4326)` and GiST indexes. Prisma treats these geography fields as unsupported optional values; use parameterized raw SQL for spatial reads/writes.

## Requirements and setup

- Node.js 26 (the current environment uses 26.15.1) and npm 11+
- PostgreSQL 18 with PostGIS

Local development uses the `aaharsetu_db` database and dedicated non-superuser role `aaharsetu_app`. Keep PostgreSQL reachable from the Windows host context; restricted command sandboxes may not reach host `localhost`.

In PowerShell from the repository root:

```powershell
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Set a random JWT_SECRET of at least 32 bytes and set `DATABASE_URL` in `.env` to the local PostgreSQL URL for the machine. Never commit `.env` or include its contents in logs, screenshots, or chat.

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
npm run verify:passwords
npm run verify:ui
npm run verify:production
npm run dev:frontend
npm run dev:backend
```

`npm run db:migrate` applies committed migrations without dropping or resetting data. Set a random `JWT_SECRET` of at least 32 bytes in `.env`; use a separate secret for each environment. For development seed accounts only, set a temporary 12–72 byte `DEV_SEED_PASSWORD` in the local environment and run `npm run db:seed` while `NODE_ENV=development`. The seed creates deterministic local Donor, NGO, Delivery Partner, and Admin accounts; never run it against production. The seed password is not printed or committed.

## Identity API

The API starts at port 5000. Auth endpoints and request/response examples are documented in [docs/API.md](docs/API.md). Passwords are hashed with bcrypt cost 12, login and registration are rate limited, access JWTs expire after 15 minutes, and logout revokes the backing database session immediately. Web sessions use HttpOnly cookies. Native clients can still use bearer authentication. Login errors do not reveal whether an account exists.

## Phase 05 backend

Run `npm run db:migrate` and `npm run db:generate` before starting the updated server. Use a dedicated migrated development database for verification. The operations suite creates temporary accounts, tests both delivery paths through HTTP, races duplicate requests and removes its fixtures. Run suites sequentially so the analytics tests have a stable baseline.

Admins manually check organization credentials. The assigned collector or an admin must physically inspect the food. A report pauses the entire batch and invalidates codes. Only an admin can release a hold after physical reinspection. Rejection is final. Each accepted claim has its own delivery and one full distribution confirmation. See [operations API](docs/API.md#phase-05-operations) for the handover protocol and metrics. No paid services are required.

## Password recovery and account settings

All four roles can open Forgot password from login. Reset links expire after 15 minutes and work once. Open the latest email again if you reload the form. Profile includes Change password, which requires the current password. Either update signs the account out everywhere. Sign in again with the new password.

Run npm run db:migrate and npm run db:generate after updating. Existing credentials remain valid. Recovery email is disabled without SMTP_HOST. Obtain approval before connecting an external service. See .env.example and [deployment instructions](docs/DEPLOYMENT.md). Password changes work independently of SMTP.

Run npm run verify:passwords on a migrated development database with Chrome. It uses temporary accounts, a loopback-only SMTP receiver and synthetic messages. No real email credentials or delivery service are required.

## Phase 06 frontend

Start both workspaces with `npm run dev` and open the local Vite URL. The landing page, login and registration live at `/`, `/login` and `/register`. Public registration supports Donor, NGO and Delivery Partner. Existing admins use the same login page. The API role determines the protected overview route under `/dashboard/` (donor, ngo, delivery-partner or admin). The overview shows account and organization details. `/profile` edits the name, phone and image URL. Verified Donor and NGO accounts also have the Phase 07 workflows below.

Browser sessions survive reloads and tab changes until expiry or revocation. No authentication token is stored in JavaScript-accessible storage. The client checks the profile while visible and on tab return. Logout calls the server revocation endpoint. Keep API authorization checks in place. When hosting the SPA, serve index.html for non-API browser routes and forward /api to Express.

Tailwind theme tokens, responsive layouts and focus styles live in frontend/src/styles.css. The original mark and food rescue illustration are served locally, as are DM Sans and Fraunces. Shared controls live in frontend/src/ui.tsx.

Run `npm run verify:ui` from the repository root against a migrated development database with Chrome installed (or set BROWSER_CHANNEL to msedge for Edge). The script launches temporary Vite and API listeners, checks layouts and WCAG 2.0/2.1 A and AA rules with axe, exercises real authentication and profile requests, and cleans up temporary records. Set UI_SCREENSHOTS to 1 to save local screenshots under ignored frontend/dist. Browser automation does not replace manual assistive technology testing.

## Phase 07 donor and NGO dashboards

Use a verified organization account for each role. Pending accounts can view review status, notifications and their profile. Open separate browser sessions for simultaneous testing.

- Donors publish food with photos, classification, storage, pickup coordinates, local preparation and deadline times and declarations. Donations lists the latest 100 listings. Meal impact totals cover all servings for the signed-in donor. Other units remain separate.
- NGOs create or edit a requirement with coordinates or browser geolocation. Discover searches from that requirement within 1?100 km and shows matching food and available quantities. A claim reserves the exact requested amount or returns a conflict. Availability polls every five seconds while visible and refreshes after operations. PostgreSQL locks decide competing allocations.
- In Pickups, choose self-pickup or request an admin-assigned delivery. A request stays pending until assigned. For self-pickup, physically inspect the food before recording a decision. The donor issues a short-lived code. The NGO can photograph the QR with a supported mobile browser or enter the eight digits. QR decoding stays in the browser. Confirm distribution only after the whole allocation is distributed. Completed records and ratings are in History.
- Photos are public by opaque URL. Use only food images suitable for public sharing. The server converts them to WebP in PostgreSQL. Keep legacy backend/uploads files for older listings. Monitor storage and plan a reviewed policy for unreferenced photos. No third-party storage or geocoding service is required.

Run `npm run verify:ui` with Chrome and a development database. The suite creates isolated accounts, verifies their organizations in the fixture, uploads the project illustration, checks PostGIS discovery, a stale capacity conflict, partial allocation, inspection, QR confirmation, distribution, impact and feedback. It removes its own database fixtures and uploaded photo. Run `npm run verify:operations` for pending delivery assignment, partner handovers and safety restrictions. The browser suite also exercises administrator approval, assignment and partner pickup and delivery.

## Administration, delivery and release checks

Administrators review registration references manually, approve or suspend organizations, assign verified partners and review safety reports. Closing an incident leaves the hold intact. Physical reinspection is required for release. The analytics overview uses database totals. Partners can view their assignments and route coordinates, inspect batches, confirm pickup, start transit and confirm delivery using a second code. History, ratings and notifications are account-scoped.

Use separate browser profiles to exercise different roles. The production build includes an install manifest, icons and a service worker with a static offline fallback. Transactions require connectivity. Follow [deployment and Android preparation](docs/DEPLOYMENT.md) for hosting, secure cookies, PostgreSQL, production checks and release limitations.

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
