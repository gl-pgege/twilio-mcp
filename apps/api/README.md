# api

NestJS 12 (ESM) REST API under `/api`. Validation uses zod schemas from `@twilio-mcp/contracts`. Data access uses `@twilio-mcp/database`.

```
src/config      env validation
src/database    Prisma client provider
src/modules     one folder per feature module; register in modules/index.ts
```

Env: `PORT`, `DATABASE_URL`, `WEB_ORIGIN`, `ENABLED_MODULES` (`all` or a comma list such as `health,calls,twilio,autopilot,mcp`). `twilio`, `autopilot` and `mcp` all share the in-process `calls` state, so run them in one process (ADR 0008). Call settings: see `.env.example`.

Scripts: `dev`, `build`, `start`, `test`, `lint`, `typecheck`.
