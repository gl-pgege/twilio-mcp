# web

React 19, TypeScript, Vite, React Router, React Query, Tailwind v4, shadcn.

```
src/app          providers, router, routes (composes features)
src/components   ui (shadcn), layouts, errors, theme
src/config       typed env
src/features     one folder per feature: api, components
src/lib          api client, query client, utils
src/styles       theme.css (palette and tokens), globals.css
src/testing      test setup
```

Env: `VITE_API_URL` (from the root `.env`). Add shadcn components with `npx shadcn@latest add <name>` inside this folder. Class merging uses shadcn's `cn` package, re-exported from `src/lib/utils.ts`.
