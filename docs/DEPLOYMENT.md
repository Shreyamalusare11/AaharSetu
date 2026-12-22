# AaharSetu deployment guide

This is a preparation guide. No hosting resources are provisioned by the repository. Use an isolated staging database and a reviewed backup before production migration. The current application expects the SPA and Express API to share one HTTPS origin.

## Free-tier pilot

A small evaluation can use a [Render web service](https://render.com/docs/web-services) and [Neon Free](https://neon.com/pricing) in nearby regions. Review current allowances and disable paid upgrades. [Render Free](https://render.com/docs/free) spins down when idle and loses changes to its local filesystem on restart. Cold starts and free plan quotas can interrupt time-sensitive pickups. Do not rely on this arrangement for a live food rescue service without resolving availability, monitoring, privacy and backup requirements.

1. Create a separate PostgreSQL database using the tested PostgreSQL 18 major version when available. Enable [PostGIS](https://neon.com/docs/extensions/postgis) with `CREATE EXTENSION IF NOT EXISTS postgis;` using the owner account. Verify `SELECT PostGIS_Version();` and geography support. Keep the runtime role separate from the migration owner. Grant the runtime role CONNECT on the database, USAGE on public and SELECT, INSERT, UPDATE and DELETE on application tables. Restrict access to migration metadata. Configure equivalent privileges for future tables. No runtime superuser privileges are required.
2. Back up the existing database and any legacy backend/uploads directory. Check migration status with `npx prisma migrate status --config prisma7.config.ts`. Inspect pending SQL. In an authorized release environment using a direct owner connection, install dependencies with `npm ci --include=dev` and run `npm run db:migrate`. Do not reset the database. Confirm all five migrations are recorded. The fourth adds WebP storage and four indexes. The fifth adds nullable reset metadata and a unique digest index. Plan for index creation locks on large tables. New uploads persist in PostgreSQL. Existing disk photos must remain mounted or be copied by an operator into DonationPhoto with the same UUID after verification. A redeploy alone does not copy them.
3. Establish the first administrator through a controlled operator process. Use a unique verified identity and a bcrypt credential with the application cost of 12. Never enable public admin registration or use the development seed in production. Verify access with a separate staging account before cutover.
4. After explicit approval for a release, create a Render Node web service connected to the GitHub repository `Shreyamalusare11/AaharSetu`, using the repository root as the service root directory. Keep automatic deploys disabled until the release is approved. Set [NODE_VERSION](https://render.com/docs/node-version) to a supported patched Node 26 release (tested locally on 26.15.1 with npm 11). Include native optional dependencies for sharp. Set the build command to `npm ci --include=dev && npm run db:generate && npm run build`. Set the start command to `npm start`. Configure the health check at /api/health. Express binds to 0.0.0.0 and the PORT assigned by Render in production and serves frontend/dist. Do not run the Vite development server publicly.
5. Set the environment in the host's secret manager. Never put secrets in VITE variables or a committed file.

For the existing Vercel frontend at `https://aahar-setu.vercel.app`, set one Render backend environment variable named `CLIENT_URL` to exactly `https://aahar-setu.vercel.app` (no trailing slash). Do not add duplicate keys. This is the origin checked by the production API and used when generating password-recovery links. Do not change the local `.env` or `.env.example`; they keep the localhost origin for development.

Important: setting `CLIENT_URL` does not by itself make a separately hosted Vercel frontend work with the Render API. The frontend currently sends relative `/api` requests and uses same-origin session cookies; the production backend does not currently provide cross-origin API support. The supported deployment is to serve the frontend and API from one origin, as described below. To keep the frontend on Vercel, configure a same-origin `/api` proxy to the Render service and verify cookie and origin behavior before production use.

| Setting | Production value |
| --- | --- |
| NODE_ENV | production |
| CLIENT_URL | `https://aahar-setu.vercel.app` for the current frontend, with no trailing slash |
| DATABASE_URL | Direct runtime PostgreSQL URL with encoded credentials and [sslmode=verify-full](https://neon.com/docs/connect/connect-securely). Keep the URL private. |
| JWT_SECRET | Unique high-entropy secret generated from at least 32 random bytes. Rotation invalidates sessions and pending codes. |
| TRUST_PROXY_HOPS | Defaults to 0. Verify the trusted ingress topology and use 1 only for one trusted reverse proxy with no shorter path. Confirm client IP handling before relying on per-IP throttling. |
| PORT | Render assigns this automatically; do not hard-code a port. |
| DEV_SEED_PASSWORD | Leave unset. |

Use the direct endpoint for the current adapter's UTC startup option. The adapter allows five database connections per Node process. Budget for migration and operator connections too. Use a single instance for the current in-memory IP and upload limits or add shared rate-limit storage before scaling out. Restrict direct access to the backend and terminate HTTPS at the trusted proxy. Preserve Host, Origin, Sec-Fetch-Site and Set-Cookie headers. Never cache /api at a CDN. Keep request bodies, cookies, bearer values, pickup codes, location details and database URLs out of logs.

## Verification and recovery

- In a migrated development database, run typecheck, build and all five integration suites sequentially as documented in README. They create temporary accounts and data and must never target production.
- Run `npm run verify:production` after building. It uses local Chrome, temporary non-production secrets and an unreachable database URL to test the built static shell without touching deployment data. This smoke test does not certify a live reverse proxy or hosted database.
- On staging, confirm TLS, health, cookie attributes, direct route reloads and allowed origins. Test admin review and both delivery routes, including a hold and an expired listing. Check that the Windows development database and production database are distinct.
- Set alerts for latency, connection exhaustion, failed logins, image growth and quota usage. Images are public to anyone with the opaque URL. Monitor unused uploads and define privacy, deletion and retention procedures. Limit service access until jurisdiction-specific food handling procedures and manual inspection training are in place.
- Before a release, test restoring database and photo backups in isolation. For rollback, stop writes and select a compatible previous build. Retain additive tables and indexes. Restore into a separate database only after approval and reconciliation. Avoid destructive migration rollback.

## PWA and future Android

The manifest uses standalone mode, root scope and 192/512 PNG icons. The production service worker provides an offline page and never queues transactions or stores protected data. Installation depends on browser support and HTTPS. Validate install, permissions, QR capture and location accuracy on physical Android devices before rollout. Use manual OTP and coordinate entry if device permissions are unavailable.

A future native client can use the existing JSON bearer contract without the web header. Keep authentication material in platform-backed secure storage, enforce TLS and clear it on logout. Use the same server-controlled roles, idempotency keys and live inspection and handover checks. No Android signing key, package or store release is included.

## Recovery email

Obtain explicit approval before configuring an external SMTP provider. Set CLIENT_URL to the public HTTPS origin, independent of incoming Host headers. Store SMTP_HOST, SMTP_PORT, SMTP_MODE, SMTP_USER, SMTP_PASSWORD and SMTP_FROM in the backend secret manager. Use an authorized plain sender address. Use tls for implicit TLS (typically 465) or starttls for a mandatory TLS upgrade (typically 587). The local mode is limited to unauthenticated loopback outside production. Do not enable SMTP tracing, HTTP body logging or email link tracking. Apply the password recovery migration before startup. Never include live reset links in helpdesk tickets.

Leave SMTP_HOST unset until the host permits outbound SMTP and the approved sender has been verified. The API then returns a uniform 503 for email requests. [Render Free](https://render.com/docs/free) blocks outbound ports 25, 465 and 587. For email recovery, choose a host permitting the approved transport or a supported alternative TLS port. In-process delivery is best effort. A restart can interrupt a pending email. A failed send clears the matching token and emits only a generic failure message. Verify delivery and recovery using controlled accounts in staging before announcing availability.
