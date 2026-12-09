# 0001: Nx with Yarn 4 workspaces

Each project (`apps/*`, `packages/*`, `infra`) has its own `package.json` and owns its dependencies. `yarn install` runs once from the root. Nx is package-based: it reads each project's scripts as targets and `nx.json` `targetDefaults` add caching and ordering (`^build` before build, typecheck, test, dev). Root `package.json` scripts are thin `nx` wrappers. The Yarn release is vendored so Corepack is not required.
