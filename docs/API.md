# AaharSetu API

Base URL: `http://localhost:5000/api` (Vite proxies `/api` during local frontend development). JSON request bodies are limited to 32 KB.

## Health

### `GET /health`

Returns `200 { "status": "ok", "database": "connected" }` when PostgreSQL responds; otherwise `503` with a generic unavailable status.

## Authentication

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

Requires `Authorization: Bearer <accessToken>`. Returns `204` and revokes the current database session; subsequent use of that token returns `401`.

### `GET /auth/profile`

Requires a bearer token. Returns the authenticated user's profile and organization summary.

### `PATCH /auth/profile`

Requires a bearer token. Accepts one or more of `displayName`, `phone`, and `avatarUrl`; unknown fields are rejected. Role, email, organization ownership, and status cannot be changed through this endpoint.

## Authorization conventions

Protected route handlers use `requireAuth` and then `requireRoles("NGO", ...)` as appropriate. The middleware checks JWT signature/issuer/audience/expiry, a non-revoked matching database session, and the current user status and role from PostgreSQL. Permission failures return `403`; missing, expired, or revoked authentication returns `401`. No donation, claim, delivery, inspection, distribution, review, incident, or notification workflow endpoints are exposed in this phase.

## Safe error shapes

Validation errors use `400 { "error": "..." }`; authentication errors use `401`; authorization errors use `403`; duplicate account registration uses `409`; unexpected API failures use a generic `500`. Internal stack traces and database error details are not returned.
