# Releasing OpenFeedback (Maintainer Guide)

This guide covers how maintainers package, version, and publish OpenFeedback libraries to **npm (`pnpm`)** and container images to **GHCR (`ghcr.io/actiondev-oss/openfeedback`)**.

---

## 1. Publishable Packages (`@openfeedback/*`)

| Package | Exports | Purpose |
| :--- | :--- | :--- |
| **`@openfeedback/widget`** | `.` (Web Component) + `./headless` (pure forensic engine) | Drop-in `<open-feedback>` widget or headless forensic primitives |
| **`@openfeedback/mcp-schema`** | `.` | Shared Zod schemas, MCP tool contracts, `AgentHandoffEnvelope` |
| **`@openfeedback/db`** | `.` | Drizzle multi-tenant schema + SQLite/D1 SQL migrations |
| **`@openfeedback/server`** | `.` | Hono core app + multi-cloud adapters (Cloudflare, Vercel, AWS, Node) |

---

## 2. `pnpm` Publishing Rules (Monorepo Safety)

1. **Always use `pnpm -r publish` (never `npm publish`):** `pnpm` automatically rewrites `workspace:*` references to exact SemVer ranges in the published tarball.
2. **Manifest discipline:** Every publishable `package.json` declares `"files": ["dist", "README.md", "LICENSE"]`, `"publishConfig": { "access": "public" }`, and explicit `"exports"` (`types` + `import`).
3. **Supply-chain hardening:** `pnpm-workspace.yaml` enforces `minimumReleaseAge: 4320` (3-day cooldown) and CI runs `pnpm install --frozen-lockfile --ignore-scripts`.
4. **Local pre-release verification:** run `pnpm --filter @openfeedback/widget pack` to generate an identical `.tgz` tarball and test it in a consumer app before publishing.

---

## 3. Automated Release Flow (Google Release Please → npm + GHCR)

1. PRs merge into `main` using **Conventional Commits** (`feat:`, `fix:`, `security:`, `docs:`).
2. **Google Release Please** accumulates changes into a single synchronized Release PR (`chore: release main`, `linked-versions`) updating `CHANGELOG.md` and `package.json` versions.
3. Merging the Release PR creates the Git Tag + GitHub Release and triggers:
   - **`publish-npm`** (when `NPM_TOKEN` secret is configured): builds, tests, and runs `pnpm -r publish --access public --no-git-checks --provenance`.
   - **`publish-ghcr`**: builds the non-root `Dockerfile` and pushes `ghcr.io/actiondev-oss/openfeedback:<version>` and `:latest`.
