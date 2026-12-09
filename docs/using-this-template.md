# Using this template

## Start a new app

1. Run the stack-currency protocol in `CLAUDE.md`.
2. Copy the template folder to the new project path, delete `.git`, `node_modules`, `.nx` and `dist`.
3. `node tools/init.mjs <scope> [project-name]` renames `@twilio-mcp/*` and the compose project.
4. `yarn install && yarn start`.
5. Change `POSTGRES_PORT` in `.env` if another project's database is running.
6. Replace the `notes` example with your domain, or keep it until the first real feature exists.

## Add a web feature

Create `apps/web/src/features/<name>/{api,components}`. Add the route in `apps/web/src/app/router.tsx` and `app/routes/`. Add the feature to nothing else: the lint rules already cover `src/features/**`.

## Add an API module

Create `apps/api/src/modules/<name>/` with a module, controller and service. Register it in `modules/index.ts`. Put request and response schemas in `packages/contracts/src/<name>/` and export them from its `index.ts`.

## Change the database

Edit `packages/database/prisma/schema.prisma`, run `yarn db:migrate`, commit the migration. Dependents rebuild the client through Nx (`^build`).

## Shared package workflow

Packages build to `dist`. After editing one, `yarn nx run <package>:build` (or run `yarn nx run <package>:dev` for tsc watch). `yarn dev` builds packages once before starting.

## Run the API split

`ENABLED_MODULES=health PORT=3001 yarn nx run api:start` after `yarn nx run api:build`. See ADR 0005.
