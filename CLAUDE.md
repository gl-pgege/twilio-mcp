# Agent guide

Twilio MCP: an MCP server that lets agents place and hold phone calls (Twilio ConversationRelay + Claude autopilot). Built from the fullstack template: Nx + Yarn 4 monorepo, React web console, NestJS API, shared Prisma and contracts packages. Call design: README.md and ADRs 0008-0009.

## Commands

Run everything from the repo root. Prefer `nx` through the yarn scripts in the root `package.json`.

- `yarn install`, then `yarn start` (infra + migrations + dev servers)
- `yarn dev`, `yarn dev:web`, `yarn dev:api`
- `yarn infra:up|down|logs|reset`, `yarn db:migrate|deploy|studio`
- `yarn build|lint|typecheck|test`, `yarn graph`
- One project: `yarn nx run <project>:<target>` (projects: `web`, `api`, `database`, `contracts`, `infra`)

## Rules

- No code comments unless needed to understand non-obvious code.
- Types and schemas used by more than one project live in a package (`packages/contracts`, `packages/database`). Never copy a type between web and api.
- Web follows bulletproof-react. Features never import other features or `app`. Shared code never imports features or `app`. Oxlint enforces this in `apps/web/.oxlintrc.json`.
- API features are self-contained Nest modules registered in `apps/api/src/modules/index.ts`. Modules talk to each other only through exported services.
- API and packages are ESM: relative imports end in `.js`.
- Server state uses React Query. Client state uses React Context.
- Colors come from semantic tokens in `apps/web/src/styles/theme.css`. No raw colors in components.
- Do not name package scripts after Yarn built-ins (`up`, `add`, `remove`, `run`, `set`, `info`, ...): Yarn runs the built-in instead.
- Record architectural decisions as short ADRs in `docs/decisions/`.

## Stack-currency protocol

This template must not silently fall behind. Before scaffolding a new app from it, or upgrading it:

1. Read `docs/stack.md`. For each row, search for deprecations, new major versions and current community consensus. Compare with `last verified`.
2. Tell the user about every warning or better alternative before proceeding. Never swap a choice silently.
3. Offer to update the template. If accepted, change the code, `docs/stack.md` (including `last verified`) and the affected ADR.
4. At any time, if you know a better way to do something than this template does it, say so in the same turn, even if it is not listed in `docs/stack.md`.

Check peer dependency ranges before adopting a new major (for example `npm view <pkg>@<version> peerDependencies`). Check `dist-tags` before trusting `latest`.
