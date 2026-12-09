# 0002: Web structure

Bulletproof-react: `app` (providers, router, routes) composes `features`; `components`, `lib`, `config` are shared. Imports flow one way: shared → features → app. Within a feature use relative imports. Oxlint `no-restricted-imports` overrides in `apps/web/.oxlintrc.json` enforce this. A feature owns its `api` (React Query hooks), `components` and any `context`.
