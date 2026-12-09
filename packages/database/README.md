# @twilio-mcp/database

Prisma schema, migrations, generated client and `createPrismaClient(connectionString)`. The client is generated into `src/generated` (gitignored) by `yarn nx run database:generate`, which `build` runs first.

Scripts: `generate`, `build`, `migrate` (dev), `deploy`, `studio`. Reads `DATABASE_URL` from the root `.env`.
