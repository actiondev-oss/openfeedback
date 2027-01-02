# RFC-0007: All-in-One Self-Host Monolith, Persistent SQLite & Metrics/Dashboard API

- **Status:** Accepted (In Progress — Wave 1)
- **Target Packages:** `@openfeedback/db`, `@openfeedback/server`, `@openfeedback/app` (planned UI), `Dockerfile`, `docker-compose.yml`

---

## 1. Motivation

Self-hosted open-source products win adoption when deployment is effortless (the **OpenWebUI / Dify / OpenShip** model): set a few environment variables, mount one persistent volume (`/data`), run `docker compose up -d`, and immediately get:
1. **Web Panel (`/`)** — Metrics dashboard, friction cluster triage, `/onboarding`, `/oauth/authorize`, and `/settings`.
2. **REST API (`/v1/*`)** — Feedback ingestion, metrics, cluster management, and project configuration.
3. **Bidirectional MCP (`/mcp`, `/mcp/onboarding`)** — Stateless Streamable HTTP with OAuth 2.1 PKCE.
4. **Embedded Widget (`/widget.js`)** — Same-origin delivery of `@openfeedback/widget` with zero CORS friction.
5. **Persistent Embedded Database (`/data/openfeedback.db`)** — Zero-config SQLite with automatic schema migration on startup.

Keeping `packages/app`, `packages/server`, `packages/widget`, `packages/db`, and `packages/mcp-schema` in one unified monorepo eliminates dual-repo drift, CORS headaches, and multi-service setup barriers for self-hosters while preserving full multi-cloud portability (Cloudflare Workers/D1, Vercel, AWS Lambda).

---

## 2. Single-Container Environment Contract

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `8787` | Single HTTP port serving Panel (`/`), API (`/v1/*`), MCP (`/mcp`), and Widget (`/widget.js`) |
| `PUBLIC_BASE_URL` | `http://localhost:8787` | External origin for OAuth 2.1 metadata, Magic Links, and widget snippets |
| `DATA_DIR` | `./data` (Docker: `/data`) | Directory for persistent SQLite database (`openfeedback.db`) |
| `DATABASE_PATH` | `${DATA_DIR}/openfeedback.db` | Optional explicit path to SQLite DB file (or `:memory:` for ephemeral runs) |
| `OPENFEEDBACK_API_TOKEN` | *(optional)* | Static bearer/admin token protecting `/mcp` and `/v1/metrics/*`, `/v1/clusters/*`, `/v1/projects/*` in single-tenant/self-host mode |
| `RETENTION_DAYS` | `60` | LGPD automatic expiration window for raw feedback items |
| `CORS_ORIGIN` | `*` | Allowed CORS origins for cross-site widget ingestion |

---

## 3. Persistent SQLite Storage Adapter (`NodeSqliteStorageAdapter`)

- Uses Node.js 22 native `node:sqlite` (`DatabaseSync`) — **zero native C++ build dependencies** (`node-gyp` not required on Alpine, Linux, macOS, or Windows).
- Enables `PRAGMA journal_mode = WAL;` and `PRAGMA foreign_keys = ON;`.
- Runs idempotent DDL migrations automatically on startup (`CREATE TABLE IF NOT EXISTS ...`) plus additive column migrations (`injection_risk_score`, `quarantined`, `resolved_at`), ensuring zero-downtime upgrades across container restarts.
- Automatic LGPD TTL pruning removes expired rows from `feedback_items` on startup and on periodic maintenance intervals.

---

## 4. Metrics & Dashboard Management API (`/v1/*`)

All dashboard management endpoints accept either an authenticated OAuth 2.1 Bearer token or the configured `OPENFEEDBACK_API_TOKEN` (when set; open in local dev when unset).

| Endpoint | Method | Purpose |
| :--- | :---: | :--- |
| `/v1/metrics/overview` | `GET` | KPI summary: total feedback, open/in-progress/resolved clusters, resolution rate, avg resolution hours, PII redacted count, OWASP MCP06 quarantined count, opt-in count, breakdowns by `channel`, `severity`, `category`, and `status`. |
| `/v1/metrics/timeseries` | `GET` | Daily volume buckets (`?days=7\|30\|90`, `?projectId=...`) for feedback reports, resolved clusters, PII redactions, and quarantined payloads. |
| `/v1/clusters` | `GET` | Paginated/filtered cluster list (`?status=`, `?severity=`, `?projectId=`, `?sinceDays=`, `?limit=`) for the triage board. |
| `/v1/clusters/:id` | `GET` | Full cluster detail with separated `trustedTelemetry` and `untrustedUserReports` (OWASP MCP06 safe). |
| `/v1/clusters/:id` | `PATCH` | Update `status`, `prOrCommitUrl`, and `notes` from the Web Panel. |
| `/v1/projects` | `GET` | List provisioned tenants/projects with feedback totals and `publicWidgetKey` metadata. |
| `/v1/projects/:id` | `PATCH` | Update `name` and `allowedOrigins` for a project. |
| `/widget.js` | `GET` | Serves the compiled `@openfeedback/widget` bundle directly from the same container origin. |
