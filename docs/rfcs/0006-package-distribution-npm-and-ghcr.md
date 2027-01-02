# RFC-0006: Package Distribution (`pnpm` / npm), GHCR Container & Multi-Cloud Delivery

- **Status:** Accepted (Ready for Implementation — Wave 1)
- **Target Files:** `packages/*/package.json`, `.github/workflows/release-please.yml`, `Dockerfile`, `docker-compose.yml`

---

## 1. Motivation

OpenFeedback must be trivial to adopt both as **embeddable libraries** (`pnpm add @openfeedback/widget`) and as a **self-hosted service** (`docker pull ghcr.io/actiondev-oss/openfeedback:latest` or 1-click deploy on Cloudflare Workers, Vercel, AWS SAM, or Docker/OpenShip).

## 2. npm / `pnpm` Monorepo Publishing Standards

- **Publishable Packages:**
  - `@openfeedback/widget` (default Web Component + `./headless` subpath export)
  - `@openfeedback/mcp-schema` (Zod contracts + TypeScript types)
  - `@openfeedback/db` (Drizzle multi-tenant schema + SQL migrations)
  - `@openfeedback/server` (Hono app + multi-cloud adapters)
- **Manifest Discipline:**
  - Every publishable `package.json` defines `"files": ["dist", "README.md", "LICENSE"]`, `"publishConfig": { "access": "public" }`, and explicit `"exports"` with `types` + `import`.
  - Always publish via **`pnpm -r publish --access public --no-git-checks --provenance`** so `workspace:*` references are rewritten to exact SemVer ranges automatically.
- **Local Pre-Release Verification:**
  - Validate tarballs in consumer apps locally via `pnpm --filter @openfeedback/widget pack` before cutting a public release.

## 3. Automated Release Pipeline (Google Release Please → npm + GHCR)

1. PRs merge into `main` using **Conventional Commits** (`feat:`, `fix:`, `security:`, `docs:`).
2. **Google Release Please** maintains a synchronized Release PR (`linked-versions`) bumping all packages and updating `CHANGELOG.md`.
3. Merging the Release PR triggers two automated publish jobs:
   - **`publish-npm`:** builds, runs tests, and publishes updated `@openfeedback/*` packages to npm with `--provenance`.
   - **`publish-ghcr`:** builds the root `Dockerfile` and pushes `ghcr.io/actiondev-oss/openfeedback:<version>` and `:latest`.
