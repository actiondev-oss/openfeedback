# RFC-0007: Agent Discovery (`GET /mcp`, Server Card, `/llms.txt`), Public Intake MCP & Opt-In Auto-IndexNow

- **Status:** Implemented
- **Target Packages:** `@openfeedback/mcp-schema`, `@openfeedback/server`, `@openfeedback/app`

---

## 1. Motivation

When a human opens `https://<host>/mcp` in a browser or an AI agent (ChatGPT, Meta Muse, Antigravity, Claude, Cursor, Perplexity) tries to discover where to send feedback for an organization:
1. Returning `404` on `GET /mcp` breaks discoverability and forces manual configuration.
2. Self-hosted teams should not have to manually author `llms.txt`, JSON-LD, `sitemap.xml`, `robots.txt`, and `IndexNow.org` key files just to let AI search engines and personal agents discover their official feedback channel.

---

## 2. Phase A — Standard MCP Discovery Stack

1. **`POST /mcp` (`initialize.instructions`):** Returns the official MCP `instructions` field with concise agent guardrails (consent-first `identityMode`, OWASP MCP06 untrusted-data handling, no autonomous loop closure).
2. **`GET /mcp` (Content Negotiation):**
   - `Accept: text/event-stream` → `405 Method Not Allowed` (`Allow: POST, GET, OPTIONS`) per Stateless Streamable HTTP MCP spec.
   - `Accept: text/html` → Clean HTML **MCP Server Card** with copy-paste snippets for coding and personal agents.
   - `Accept: application/json` (default) → Structured MCP Discovery JSON.
3. **`GET /.well-known/mcp/server-card.json`:** Zero-auth standardized discovery manifest.

---

## 3. Phase B — Privacy-by-Default Public Discovery & Auto-IndexNow.org

Every project starts **100% private** (`publicDiscoveryEnabled = false`, `publicIntakeMcpEnabled = false`, `indexNowEnabled = false`, `robots.txt` = `Disallow: /`).

When an admin explicitly opts in per project in `/settings`:
- **`GET /f/:slug`:** Server-rendered public feedback page with **Schema.org JSON-LD** (`Organization` + `ContactPoint` + `WebAPI`), embedded `<open-feedback>` widget, and MCP connection instructions.
- **`GET /llms.txt`:** Concise Markdown guide for LLM search and personal agents.
- **`GET /robots.txt` & `GET /sitemap.xml`:** Automatically expose only opted-in public pages and `/llms.txt`.
- **`POST /mcp/public`:** Strictly isolated Public Intake MCP endpoint exposing **only** `submit_feedback` and `check_feedback_status` (never exposes cluster listing, telemetry, or admin mutations).
- **Auto-IndexNow.org:** Automatically generates and serves `GET /:indexNowKey.txt` and provides `POST /v1/projects/:id/indexnow/ping` (with 6-hour anti-spam cooldown) to push URL updates to `https://api.indexnow.org/indexnow` (Bing / ChatGPT Search / DuckDuckGo / Yandex).
