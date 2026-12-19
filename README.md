# AaharSetu

This repository currently contains the PostgreSQL and Prisma environment baseline. It has no application features or domain models yet.

## Database stack

- PostgreSQL 18 with PostGIS enabled
- Dedicated non-superuser role: `aaharsetu_app`
- Database: `aaharsetu_db`
- Prisma ORM 7 with the PostgreSQL driver adapter

`DATABASE_URL` is stored in the ignored `.env` file. For a fresh checkout, copy `.env.example` to `.env` and set a URL for the local PostgreSQL instance. Never commit `.env` or paste its values into logs or chat.

## Setup and checks

```powershell
npm install
npm run db:validate
```

To verify a connection through the Prisma CLI in PowerShell:

```powershell
'SELECT 1;' | & '.\node_modules\.bin\prisma.cmd' db execute --stdin --config .\prisma7.config.ts
```

The Prisma schema intentionally contains no application models. Add domain models and migrations after the application work is approved; then generate the Prisma Client.
