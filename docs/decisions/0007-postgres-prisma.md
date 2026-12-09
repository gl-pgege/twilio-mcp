# 0007: Postgres and Prisma

Postgres 17 runs in Docker (`infra`). Prisma 7 with the `pg` driver adapter, pinned exactly (see `docs/stack.md`). Migrations live in `packages/database/prisma/migrations`. `yarn db:migrate` creates and applies dev migrations, `yarn db:deploy` applies existing ones. Services create their client with `createPrismaClient(DATABASE_URL)`.
