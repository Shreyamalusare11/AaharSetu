# AaharSetu API

Base URL: `http://localhost:5000/api` (Vite proxies `/api` during local frontend development). JSON request bodies are limited to 32 KB.

## Health

### `GET /health`

Returns `200 { "status": "ok", "database": "connected" }` when PostgreSQL responds; otherwise `503` with a generic unavailable status.

## Authentication

Browser clients send X-AaharSetu: web on same-origin requests. Login and registration return the user and expiresIn and set a 15-minute HttpOnly, SameSite=Strict cookie. The production cookie uses the __Host- prefix, Secure and path /. Local development scopes its cookie to /api. The browser never receives a token in the JSON body. X-Account carries the current user ID on authenticated requests so a stale tab cannot mutate a different account after another login. Cookie calls without the application header or with a conflicting fetch site are rejected. Authenticated responses are not cacheable.

GET /auth/session returns 204 without a cookie, 401 for an expired or revoked cookie, or 200 with the current safe user profile and remaining expiresIn seconds. Reload does not renew expiry. POST /auth/logout revokes the session and clears the browser cookie.

The bearer examples below describe the alternative native client contract. Omit the web header for bearer login. Keep the token in protected platform storage, never URLs. Both modes use the same authorization and revocation checks.

Registration and login allow at most 10 requests per client IP per 15 minutes. Authentication errors never include password hashes, SQL details, or connection information. Public registration supports `DONOR`, `NGO`, and `DELIVERY_PARTNER`. `ADMIN` is rejected and can only be provisioned through the development-only seed process or a trusted operator process.

### `POST /auth/register`

Request:

```json
{
  "email": "person@example.org",
  "password": "a-long-private-password",
  "displayName": "Example Person",
  "phone": "+91 9000000000",
  "role": "DONOR",
  "organizationName": "Example Kitchen"
}
```

`phone` is optional. Passwords must be 12–72 UTF-8 bytes. Registration creates the account, password credential, pending organization, and auth session in PostgreSQL. Success returns `201` with a safe user profile and a 15-minute bearer access token. Common errors: `400` invalid input, `403` admin registration forbidden, `409` account already exists.

### `POST /auth/login`

Request: `{ "email": "person@example.org", "password": "a-long-private-password" }`

Success returns `200` with a safe profile and a 15-minute bearer access token. Invalid credentials return the same generic `401` response whether the email is unknown or the password is wrong.

### `POST /auth/logout`

Requires the browser session or `Authorization: Bearer <accessToken>`. Returns `204` and revokes the current database session; subsequent use of that token returns `401`.

### `GET /auth/profile`

Requires the browser session or a bearer token. Returns the authenticated user's profile and organization summary.

### `PATCH /auth/profile`

Requires the browser session or a bearer token. Accepts one or more of `displayName`, `phone`, and `avatarUrl`; unknown fields are rejected. Role, email, organization ownership, and status cannot be changed through this endpoint.

## Authorization conventions

Protected route handlers use `requireAuth` and then `requireRoles("NGO", ...)` as appropriate. The middleware checks JWT signature/issuer/audience/expiry, a non-revoked matching database session, and the current user status and role from PostgreSQL. Permission failures return `403`; missing, expired, or revoked authentication returns `401`.

## Safe error shapes

Validation errors use `400 { "error": "..." }`; authentication errors use `401`; authorization errors use `403`; duplicate account registration uses `409`; unexpected API failures use a generic `500`. Internal stack traces and database error details are not returned.

## Phase 04

Use bearer authentication and a verified organization of the corresponding type. Lists return up to 100 rows.

- Donors use POST and GET /donations and GET, PATCH or DELETE /donations/:id for their own listings. NGOs can browse available listings. Accepted claims block listing edits. Linked records block deletion.
- NGOs use GET and POST /requirements and PATCH or DELETE /requirements/:id within their organization. Allocated quantities set a lower bound on edits. Claims block deletion.
- Both creation bodies require title, category, quantity (positive, up to three decimals) and unit. Requirements include location and optional future neededBy. Locations contain numeric latitude and longitude. Use ISO timestamps with offsets.
- Donations also require dietClassification (VEGETARIAN or NON_VEGETARIAN), photoUrls (1?8 HTTP or HTTPS links), preparedAt (past or present), consumptionDeadline (future), storageDetails, allergens (unique strings, possibly empty), pickupAddress, pickupLocation and both safetyDeclarationAccepted and allergenDeclarationAccepted set to true. Description is optional. Declarations are self-reported.
- GET /matching/requirements/:requirementId/donations accepts radiusKm (default 25, maximum 100) and optional category. PostGIS ranks compatible units and categories nearest first. Radius is a discovery filter. maxClaimable is the smaller remaining balance.
- NGOs POST /claims with donationId, requirementId, quantity and an Idempotency-Key header (16?128 letters, digits or . _ : -). The first transaction to lock available stock and capacity receives its requested quantity (201). Excess requests, changed retries and a second active claim for the same donation and requirement return 409. Identical retries by the same user return 200.
- GET /claims lists personal claims. DELETE /claims/:claimId lets the claimant cancel an eligible accepted claim before expiry and restores both balances atomically.

## Phase 05 operations

Prefix every path below with `/api/operations`. Use the browser session or send a bearer token. Invalid input returns 400, missing authentication 401, forbidden actions or incorrect codes 403, missing or inaccessible records 404 and state conflicts or duplicates 409.

### Admin review and tracking

- GET /organizations lists organizations, members, registration references and the last review. An admin manually checks credentials outside the API. POST /organizations/:id/review records registrationId (3?100 characters), reviewNotes (5?500) and status (VERIFIED, REJECTED or SUSPENDED). The server records reviewer and time and notifies members. Use a unique non-secret registration reference. Never send passwords or identity document images.
- GET /allocations lists accepted claims for the donor, claimant or assigned partner in a verified organization. Admins see all. Each row includes its claim ID, donor, quantity, unit, delivery status, inspection records, ratings and distribution. A partial allocation does not change the delivery status of other claims.
- GET /deliveries/:id/locations returns pickup and destination as GeoJSON points, longitude first. Available to the verified claimant, verified assigned partner and admin. Locations are copied at assignment.
- GET /incidents lists reported incidents for admins.

### Allocation actions

POST /allocations/:claimId with a JSON object containing action and only the additional fields listed below. Success returns 200. For example, an assigned collector records a physical inspection using

```json
{"action":"INSPECT","physical":true,"outcome":"APPROVED","notes":"Packaging intact on physical inspection."}
```

| Action | Caller and additional fields | Result |
| --- | --- | --- |
| SELF_PICKUP | Claiming NGO | Creates ASSIGNED delivery for self-pickup |
| REQUEST_DELIVERY | Claiming NGO | Creates a PENDING delivery and alerts admins |
| ASSIGN | Admin supplies partnerId of verified active delivery partner | Creates an ASSIGNED delivery or assigns the pending request |
| INSPECT | Collector or admin supplies physical (true), notes (5?500) and outcome (APPROVED, NEEDS_REVIEW or REJECTED) | Records physical inspection and applies safety decision |
| REPORT | Participant or admin supplies severity (LOW, MEDIUM, HIGH or CRITICAL) and summary (5?240) | Creates incident and holds batch |
| ISSUE | Donor at pickup, claiming NGO at destination | Returns otp, qrPayload and expiresAt |
| CONFIRM | Collector supplies otp as eight digits in a string | Records pickup or delivery and consumes code |
| TRANSIT | Assigned partner after pickup | Moves PICKED_UP to IN_TRANSIT |
| DISTRIBUTE | Claiming NGO supplies numeric quantity equal to full allocation | Records one COMPLETED distribution after delivery |
| RATE | Participant supplies another participant's subjectUserId, integer rating 1?5 and optional comment (5?500) | One rating per author and subject per delivered allocation |

Self-pickup uses the claiming NGO as collector. Its pickup confirmation completes delivery. For partner delivery, the partner confirms pickup, starts transit and confirms a second code issued by the NGO at the destination. A code is valid for five minutes at most, bounded by food expiry. Reissue replaces it. Five incorrect attempts invalidate it. Only a keyed digest is stored. Render qrPayload as a QR code locally or share the digits in person. Check the scanned claimId and stage against the current delivery before sending only the otp to CONFIRM. Never log or persist the response. Use HTTPS outside local development.

Inspection approval is a human attestation. Date checks and donor declarations alone cannot authorize handover. NEEDS_REVIEW or a report blocks new claims, handovers and distribution for the donation, clears all inspection approvals and invalidates outstanding codes. The admin must review all open incidents for that donation before recording a new physical APPROVED inspection. This resolves the open incidents together and clears the hold. Other allocations still need inspection. A pre-assignment review does not approve a future delivery. REJECTED permanently blocks the batch.

### Notifications and analytics

GET /notifications returns the caller's latest 100 notifications. PATCH /notifications/:id/read marks an owned notification read (204).

GET /analytics is admin-only. donatedMeals sums posted SERVINGS excluding drafts, cancellations and rejected donations. distributedMeals sums completed SERVINGS. Both are decimal strings. No conversion from boxes, weight or volume is inferred. activeDonations counts available, unexpired listings with positive remaining quantity and no hold or rejection. performance groups delivery counts by status and selfPickup. averageTransitMinutes measures completed partner pickup to delivery and is null without observations.

## Phase 07 dashboard API additions

- POST /api/photos accepts a single raw image/jpeg, image/png or image/webp body from an authenticated verified donor. Limits are 5 MiB per image, 24 megapixels and 20 requests per minute per donor. Success returns 201, a Location header and JSON with url. Use the returned /api/photos/<uuid>.webp paths in photoUrls. GET on the returned path is public. The API re-encodes to WebP and strips metadata. External HTTP(S) photo URLs remain compatible.
- GET /api/donations for donors includes impact with offered, allocated and distributed serving totals for the current donor. Offered excludes draft, cancelled and rejected listings. Allocated counts accepted claims on non-rejected donations, including completed deliveries. Distributed counts completed distribution records.
- GET /api/requirements includes the saved location coordinates. Radius and category filters on /api/matching/requirements/:id/donations use the requirement location.
- GET /api/operations/allocations?history=1 includes cancelled and accepted claims scoped to the caller, with participant names, claim times, delivery records, inspections, reviews and distributions. The default remains accepted only.
- POST /api/operations/allocations/:claimId accepts action REQUEST_DELIVERY. The claimant may change a pending request to SELF_PICKUP or cancel the claim before assignment. Assignment reuses the pending delivery. Duplicate requests return 409. Claim creation and cancellation notify the donor.

## Administrator incident closure

PATCH /operations/incidents/:id/close takes JSON with notes (5?500 characters). Admin only. Records the decision and reviewer, notifies the reporter and returns 204. Already closed incidents return 409. This action cannot approve a donation, release a safety hold or override a permanent rejection.

New WebP photo uploads persist in PostgreSQL. Legacy opaque filenames remain readable from the local uploads directory. The API never caches authenticated requests in the PWA.

## Password recovery and password changes

All roles use the same endpoints. Supply JSON and use the existing web header for browser calls. All limits below use a 15-minute window and apply per server process.

| POST path | Body | Result | Limit |
| --- | --- | --- | --- |
| /auth/forgot-password | email | 202 with the same message for every valid address when configured | 12 per IP, 3 per normalized address |
| /auth/reset-password | token, newPassword | 200 with success true | 15 per IP |
| /auth/change-password | currentPassword, newPassword | 200 with success true | 12 per IP, 5 per authenticated user |

Forgot and reset are public. Change requires a valid session. Invalid input, incorrect current passwords, unchanged passwords and invalid or expired links return 400. Missing authentication returns 401. Rate limits return 429. Without configured SMTP, valid recovery requests return 503 uniformly.

The server generates 32 random bytes, stores a SHA-256 digest and an expiry, and sends the token in the URL fragment of /reset-password. The SPA removes the fragment before routing and submits the token in the POST body. Do not put secrets into query strings, analytics, logs or browser storage. New requests replace previous links. Only active accounts with credentials receive email. Delivery runs asynchronously and 202 does not confirm delivery.

New passwords must be nonblank, at least 12 characters and at most 72 UTF-8 bytes. Both updates replace the bcrypt hash, invalidate outstanding recovery links and revoke all sessions atomically. Clients must discard stale credentials and sign in again.
