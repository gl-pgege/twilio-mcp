# Stack

Last verified: 2026-11-27. See the stack-currency protocol in `CLAUDE.md`.

| Area            | Choice                                      | Version                              | Why                                                                       | Watch                                              |
| --------------- | ------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------- | -------------------------------------------------- |
| Runtime         | Node                                        | 24 (`.nvmrc`)                        | Active LTS                                                                |                                                    |
| Package manager | Yarn (node-modules linker)                  | 4.12.0, vendored in `.yarn/releases` | Workspaces, one root install. Vendored because Corepack is not guaranteed | pnpm is now the more common monorepo choice        |
| Monorepo        | Nx (package-based)                          | 24.1                                 | Task graph, caching, `affected`, `graph`                                  | Turborepo is lighter and simpler                   |
| Language        | TypeScript                                  | ~6.0.3                               | See warning 1                                                             | 7.x native compiler                                |
| Web             | React + Vite                                | 19.3 / 8.4                           | Standard                                                                  |                                                    |
| Routing         | React Router                                | 8.5                                  | Standard                                                                  |                                                    |
| Server state    | TanStack Query                              | 5.108                                | Caching, mutations, invalidation                                          |                                                    |
| Client state    | React Context                               | n/a                                  | Simple, no dependency                                                     | Zustand or similar for state that updates often    |
| UI              | shadcn (radix base, nova preset) + Tailwind | 4.23 / 4.3                           | Owned components, semantic tokens                                         | Base UI base, fast-moving CLI                      |
| Validation      | Zod                                         | 4.6                                  | One schema for web, API and types                                         |                                                    |
| API             | NestJS (Express adapter)                    | 12.6                                 | Modules, DI                                                               | `NodeAdapter` is documented as faster than Express |
| DB access       | Prisma + driver adapter (`pg`)              | 7.10.1 (exact)                       | Typed models shared as a package                                          | See warning 2                                      |
| Database        | Postgres                                    | 17                                   |                                                                           |                                                    |
| Tests           | Vitest + Testing Library                    | 5.1                                  | Nest 12 and Vite default                                                  |                                                    |
| Lint            | Oxlint                                      | 1.95                                 | Nest 12 and Vite scaffolds default                                        | No type-aware rules enabled                        |
| Format          | Prettier                                    | 3.10                                 |                                                                           |                                                    |

## Warnings recorded at creation

1. TypeScript 7.0 is `latest`. It is not used: typescript-eslint (`<6.1`), `@nestjs/swagger` (`^5.5 || ^6`) and ts-jest (`<7`) exclude it, and TS 6 deprecates `baseUrl` (not used here). The Vite scaffold already uses TS 7 for the web app, so try 7 in `apps/web` first.
2. Prisma 8 is RC but the `prisma` CLI `latest` tag points at it, while `@prisma/client` latest is 7.10.1. Both are pinned exactly to 7.10.1. Do not run `prisma@latest`. Prisma 7 requires a driver adapter and the `prisma-client` generator with an explicit output path (generated into `packages/database/src/generated`, gitignored).
3. Nest 12 is ESM-only. Validation uses `StandardSchemaValidationPipe` with zod: the `{ schema }` option on `@Body`/`@Param` is silently ignored unless the pipe is registered globally (`apps/api/src/main.ts`).
4. No OpenAPI: `nestjs-zod` does not yet list Nest 12, so `@twilio-mcp/contracts` is the API contract. Revisit.
5. The Nest 12 scaffold includes `@nestjs/observe` (a commercial telemetry product). It is intentionally not included.
6. shadcn 4 generates components that import `cn` from the npm package `cn`, shadcn's own compiled replacement for `clsx` + `tailwind-merge` (github.com/shadcn-ui/cn). `src/lib/utils.ts` re-exports it, so app code and generated components use the same helper.
7. Yarn built-ins shadow script names (`yarn up` is upgrade). Infra scripts are `start`, `stop`, `logs`, `reset` for that reason.
8. Postgres defaults to host port 5440 to avoid clashing with other local databases.

## Added for this project (2026-12-09)

| Area           | Choice                                         | Version   | Why                                                                                       | Watch                                                                              |
| -------------- | ---------------------------------------------- | --------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| MCP server     | `@nestjs/mcp` + `@modelcontextprotocol/server` | 1.0 / 2.5 | Official Nest module: decorators, guards, stateless HTTP and stdio, in-memory test client | 1.0 shipped 2026-12-04; SDK v1 (`@modelcontextprotocol/sdk`) is the previous major |
| Telephony      | `twilio` (ConversationRelay)                   | 6.4       | Speech-to-text, text-to-speech and turn detection handled by Twilio                       |                                                                                    |
| LLM (optional) | `@anthropic-ai/sdk`                            | 1.18      | Autopilot and summaries                                                                   |                                                                                    |
