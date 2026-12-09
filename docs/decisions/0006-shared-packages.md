# 0006: Shared packages

`@twilio-mcp/contracts` holds zod schemas and inferred types used by web and every service. `@twilio-mcp/database` holds the Prisma schema, migrations, generated client and `createPrismaClient`. Packages are ESM, built with `tsc` to `dist`, and consumed via `workspace:*`. Nx builds them before dependents. A type used by two projects goes in a package, never copied.
