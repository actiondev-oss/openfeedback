# RFC-0006: All-in-One Self-Host Monolith, Embedded Web Panel (`packages/app`) & Metrics API

- **Status:** Draft (Pending Final Review)
- **Supersedes:** Separate `openfeedback-app` private repository topology for self-hosted deployments
- **Target Packages:** `@openfeedback/db`, `@openfeedback/server`, `@openfeedback/app`, `@openfeedback/widget`, `Dockerfile`, `docker-compose.yml`

---

## 1. Motivation

Self-hosted open-source products win adoption when deployment takes under 60 seconds (the **OpenWebUI / Dify / OpenShip / Uptime Kuma** model): set a few environment variables, mount one persistent volume (`/data`), run `docker compose up -d`, and open the browser to a working product.

In this architecture, **a single container and a single HTTP port (`8787`)** serve the entire OpenFeedback stack on the same origin:

```mermaid
flowchart TB
    subgraph CONTAINER["Single Docker Image — ghcr.io/actiondev-oss/openfeedback (:8787)"]
      direction TB
      HONO["@openfeedback/server (Hono Web Standards)"]
      UI["/ -> @openfeedback/app (React + Vite + Tailwind SPA)"]
      WID["/widget.js -> @openfeedback/widget (Shadow DOM bundle)"]
      API["/v1/* -> Ingestion, Auth, Metrics, Clusters, Projects"]
      OAUTH["/oauth/* & /.well-known/* -> OAuth 2.1 PKCE + DCR"]
      MCP["/mcp & /mcp/onboarding -> Bidirectional Stateless MCP"]

      HONO --> UI
      HONO --> WID
      HONO --> API
      HONO --> OAUTH
      HONO --> MCP
    end

    subgraph DATA["Zero-Config Persistence"]
      SQLITE[("Default: SQLite WAL\n/data/openfeedback.db\n(Auto-migrate on boot)")]
      PG[("Optional Scale-Out:\nPostgreSQL via DATABASE_URL")]
    end

    API --> SQLITE
    API -.-> PG
    MCP --> SQLITE
    OAUTH --> SQLITE
```

### Key Benefits
- **Zero CORS & cookie friction:** Panel (`/`), OAuth consent (`/oauth/authorize`), REST API (`/v1/*`), MCP (`/mcp`), and Widget (`/widget.js`) share one origin.
- **Zero external dependencies by default:** SQLite WAL runs out of the box on a single volume (`/data`); PostgreSQL is opt-in via `DATABASE_URL` for multi-replica deployments.
- **Multi-cloud preserved:** `@openfeedback/server` keeps its Web Standards Hono core, so Cloudflare Workers/D1, Vercel, and AWS Lambda adapters remain intact.

---

## 2. Monorepo Structure

```text
openfeedback/
├── packages/
│   ├── mcp-schema/   # Shared Zod schemas (MCP tools, forensics, identity, metrics DTOs)
│   ├── db/           # Drizzle schema + SQL migrations (SQLite / Postgres / D1)
│   ├── widget/       # Shadow DOM <open-feedback> Web Component + ./headless
│   ├── server/       # Hono API + MCP + OAuth 2.1 + Auth + Metrics + Static file server
│   └── app/          # React + Vite + Tailwind SPA (Dashboard, Clusters, Onboarding, OAuth, Settings)
├── Dockerfile        # Multi-stage build compiling all packages into one lean runtime image
└── docker-compose.yml
```

---

## 3. Single-Container Environment Contract

| Variable | Default | Required | Purpose |
| :--- | :--- | :---: | :--- |
| `PORT` | `8787` | No | Single HTTP port for Panel, API, MCP, and `/widget.js` |
| `PUBLIC_BASE_URL` | `http://localhost:8787` | Recommended | External URL for OAuth metadata, Magic Links, and widget snippets |
| `DATA_DIR` | `/data` (local: `./data`) | No | Directory for embedded SQLite DB (`openfeedback.db`) |
| `DATABASE_URL` | *(unset -> SQLite)* | No | Optional PostgreSQL connection string (`postgres://...`) for scale-out |
| `SESSION_SECRET` | *(auto-generated in `/data/.secret`)* | Recommended | HMAC signing key for HttpOnly session cookies |
| `RETENTION_DAYS` | `60` | No | LGPD automatic expiration window for raw `feedback_items` |
| `CORS_ORIGIN` | `*` | No | Allowed origins for cross-site widget ingestion (`POST /v1/feedback`) |
| `OPENFEEDBACK_API_TOKEN` | *(unset)* | No | Optional static Bearer token for headless CI/automation access to `/mcp` and `/v1/*` |
| `SMTP_URL` / `RESEND_API_KEY` | *(unset -> Console log)* | No | Optional email transport enabling Magic Link login and onboarding OTP emails |

---

## 4. Database Strategy (SQLite Default + Optional Postgres)

1. **Default — Embedded SQLite (`NodeSqliteStorageAdapter`):**
   - Uses Node.js 22 native `node:sqlite` (`DatabaseSync`) with **zero native C++ build dependencies** (`node-gyp` not required).
   - Enables `PRAGMA journal_mode = WAL;` and `PRAGMA foreign_keys = ON;`.
   - Runs idempotent schema migrations automatically on startup before opening the HTTP listener.
   - Runs periodic LGPD TTL cleanup (`DELETE FROM feedback_items WHERE expires_at <= now`) on boot and every 6 hours.
2. **Optional Scale-Out — PostgreSQL (`PostgresStorageAdapter`):**
   - Activated automatically when `DATABASE_URL` starts with `postgres://` or `postgresql://`.
   - Shares the same `StorageAdapter` contract so OAuth tokens, sessions, clusters, feedback items, and FinOps usage tables work identically across SQLite and Postgres.
3. **Persistent OAuth 2.1 & Human Sessions:**
   - Moves OAuth clients, authorization codes, and access tokens from in-memory maps into database tables (`oauth_clients`, `oauth_codes`, `oauth_tokens`) so connected agents (Meta Muse, Antigravity, Claude, Cursor) survive container restarts.

---

## 5. Human Authentication & First-Boot Setup

To protect the Web Panel (`/`), `/oauth/authorize`, and the `restricted_compliance` queue without requiring SMTP on day 1:

1. **First-Boot Admin Setup (`/setup`):**
   - On a fresh database (`users` count == 0), opening `/` redirects to `/setup`.
   - The operator creates the initial Admin account (`name`, `email`, `password` hashed with `scrypt` via `node:crypto`, plus initial `orgName` and `projectName`).
   - Creating the admin account provisions the default tenant, project (`publicWidgetKey`), and sets an **HttpOnly, SameSite=Lax** session cookie (`of_session`) backed by the `sessions` table.
   - Once at least one user exists, `POST /v1/auth/setup` is permanently locked (`409 Conflict`).
2. **Standard Login (`/login`):**
   - Email + password login (`POST /v1/auth/login`), logout (`POST /v1/auth/logout`), and current session check (`GET /v1/auth/me`).
   - **Optional Magic Link:** when `SMTP_URL` or `RESEND_API_KEY` is configured, users can also sign in passwordlessly via `POST /v1/auth/magic-link`.
3. **Role & Compliance Clearance:**
   - `tenant_memberships` carries `role` (`owner | admin | member`) and `compliance_clearance` (`boolean`, default `true` for initial owner, `false` for invited members).
   - Accessing `restricted_compliance` clusters or metrics requires `compliance_clearance = true` (or OAuth scope `compliance:read`).
4. **OAuth 2.1 Consent Binding (`/oauth/authorize`):**
   - Requires an active human session cookie (`of_session`); unauthenticated visitors are redirected to `/login?next=/oauth/authorize?...`.
   - Approving an agent binds the issued token to the authenticated `userId`, `tenantId`, and selected `projectId` + scopes.

---

## 6. Metrics & Dashboard Backend API (`/v1/*`)

All dashboard management endpoints require either a valid `of_session` cookie, an OAuth 2.1 Bearer token, or the configured `OPENFEEDBACK_API_TOKEN`.

### 6.1 Auth & Session Endpoints

| Method | Path | Description |
| :---: | :--- | :--- |
| `GET` | `/v1/auth/status` | Returns `{ initialized: boolean, magicLinkEnabled: boolean, authenticated: boolean, user? }` |
| `POST` | `/v1/auth/setup` | First-boot only: creates owner user, workspace, default project, and sets `of_session` cookie |
| `POST` | `/v1/auth/login` | Authenticates with email/password and sets `of_session` cookie |
| `POST` | `/v1/auth/logout` | Revokes session in DB and clears `of_session` cookie |
| `GET` | `/v1/auth/me` | Returns authenticated user, active tenant/role, and `complianceClearance` |

### 6.2 Metrics Endpoints (All 4 Pillars in v1)

#### `GET /v1/metrics/overview?days=30&projectId=<optional>&includeCompliance=false`

Returns a single consolidated payload covering all four metric pillars:

```json
{
  "windowDays": 30,
  "productUx": {
    "feedbackCount": 142,
    "clusterCount": 24,
    "openClusters": 9,
    "inProgressClusters": 4,
    "resolvedClusters": 10,
    "dismissedClusters": 1,
    "resolutionRate": 41.7,
    "avgResolutionHours": 18.4,
    "topRoutes": [
      { "routeOrFeature": "/checkout", "reportCount": 38, "openClusters": 3 }
    ]
  },
  "privacySecurity": {
    "piiRedactedCount": 64,
    "quarantinedCount": 3,
    "complianceCount": 2,
    "byIdentityMode": {
      "identified": 52,
      "pseudonymous": 19,
      "anonymous": 71
    }
  },
  "channels": {
    "optInCount": 47,
    "optInRate": 33.1,
    "byChannel": {
      "web_widget": 88,
      "whatsapp_muse": 36,
      "mcp_agent": 18
    },
    "byCategory": { "bug": 74, "ux_friction": 41, "feature_request": 20, "praise": 7 },
    "bySeverity": { "critical": 8, "high": 31, "medium": 69, "low": 34 }
  },
  "finops": {
    "sleepAgentEnabled": false,
    "todayTokensUsed": 0,
    "dailyTokenLimit": 100000,
    "todayCostUsd": 0,
    "dailyCostCapUsd": 1.0,
    "windowTokensUsed": 0,
    "windowCostUsd": 0,
    "circuitBreakerTripped": false
  }
}
```

#### `GET /v1/metrics/timeseries?days=30&projectId=<optional>`

Returns daily buckets (zero-filled for every day in the window) for dashboard charts:

```json
{
  "windowDays": 30,
  "points": [
    {
      "date": "2027-01-01",
      "feedbackCount": 12,
      "resolvedClusters": 2,
      "piiRedactedCount": 5,
      "quarantinedCount": 1,
      "llmTokensUsed": 0,
      "llmCostUsd": 0
    }
  ]
}
```

### 6.3 Cluster Triage, Loop Closure & Project Management Endpoints

| Method | Path | Description |
| :---: | :--- | :--- |
| `GET` | `/v1/clusters` | Filterable list (`status`, `severity`, `category`, `projectId`, `sinceDays`, `includeCompliance`, `limit`) |
| `GET` | `/v1/clusters/:id` | Full cluster detail with separated `trustedTelemetry` and `untrustedUserReports` (OWASP MCP06) |
| `PATCH` | `/v1/clusters/:id` | Update `status`, `prOrCommitUrl`, `notes`, or `publicResolutionNote` (visible to `pseudonymous` blind status checks) |
| `POST` | `/v1/clusters/:id/draft-closure` | Generates a loop-closure draft + WhatsApp 24h window check + optional manual email dispatch / `wa.me` link |
| `GET` | `/v1/projects` | Lists projects with `publicWidgetKey`, `allowedOrigins`, `feedbackCount`, and `clusterCount` |
| `POST` | `/v1/projects` | Creates an additional project inside the tenant |
| `PATCH` | `/v1/projects/:id` | Updates `name`, `allowedOrigins`, or rotates `publicWidgetKey` |
| `GET` | `/widget.js` | Serves the compiled `@openfeedback/widget` bundle with `Cache-Control: public, max-age=300` |

---

## 7. Embedded Web Panel (`packages/app`)

Built with **React + Vite + Tailwind CSS**, compiled to `packages/app/dist`, and served by Hono (`serveStatic`) with SPA fallback (`index.html`) for non-API routes:

1. **`/setup` & `/login`** — First-boot admin creation and sign-in.
2. **`/` (Metrics Overview)** — KPI cards + daily chart covering Product/UX, Privacy/Security (PII + MCP06 + Identity modes), Channels (Web vs. MCP/Muse), and FinOps (BYO-LLM budget).
3. **`/clusters`** — Friction triage table + forensic inspector (DOM Anchor, Network Traces, Console Errors, Breadcrumbs) + PR link + loop-closure draft/approval + isolated **Compliance** tab (when user has `complianceClearance`).
4. **`/onboarding` & `/oauth/authorize`** — Self-service snippet generator (`<script src=".../widget.js">`), MCP client config snippets (Antigravity, Claude, Cursor, Meta Muse), and OAuth 2.1 PKCE human consent screen.
5. **`/settings`** — Projects, `publicWidgetKey`, `allowedOrigins`, LGPD retention days, and BYO-LLM / FinOps configuration (RFC-0003).

---

## 8. Acceptance Criteria (Definition of Done)

- [ ] `docker compose up -d` starts the entire stack on `:8787` with zero external services, creating `/data/openfeedback.db` automatically.
- [ ] Restarting the container preserves all users, sessions, OAuth clients/tokens, projects, clusters, and feedback items.
- [ ] First visit to `http://localhost:8787` redirects to `/setup`, creates Admin + default project, and opens the Metrics Dashboard.
- [ ] Embedding `<script src="http://localhost:8787/widget.js">` + `<open-feedback>` ingests feedback and updates `/v1/metrics/overview` and `/v1/metrics/timeseries` immediately.
- [ ] `restricted_compliance` items are hidden from default `/v1/clusters` and `/v1/metrics/overview` unless `includeCompliance=true` AND caller has compliance clearance.
- [ ] `DATABASE_URL=postgres://...` switches cleanly to PostgreSQL without changing any API or UI behavior.
