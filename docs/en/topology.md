> **Language:** **English (`en-US`)** | [Português (`pt-BR`)](../pt-br/topology.md)

# Open-Source Architecture & Self-Host Topology

This document describes the **100% open-source (MIT) architecture** of **OpenFeedback** — designed to be deployed on your own infrastructure across **Cloudflare Workers**, **Vercel**, **AWS Lambda**, or **Docker / OpenShip**.

---

## 1. Monorepo Package Boundaries

| Package | Responsibility |
| :--- | :--- |
| **`@openfeedback/mcp-schema`** | Shared Zod contracts for the 5 operational MCP tools, 3 onboarding bootstrap tools, forensic telemetry schemas, and `AgentHandoffEnvelope`. |
| **`@openfeedback/db`** | Multi-tenant Drizzle ORM schema (SQLite / Cloudflare D1 compatible) and SQL migrations (`drizzle/`). |
| **`@openfeedback/widget`** | Zero-dependency Shadow DOM Web Component (`<open-feedback>`) with `ForensicRingBuffer` (sanitized `fetch` traces, runtime errors, interaction breadcrumbs, DOM/XPath + `computedStyles`, `data-feedback-mask`). |
| **`@openfeedback/server`** | Web-Standards **Hono** core: PII Scrubber, OWASP MCP06 Prompt Injection Firewall, OAuth 2.1 PKCE (`S256`) + RFC 7591 DCR, `/mcp` + `/mcp/onboarding`, and multi-cloud adapters. |

---

## 2. Open-Source Reference Topology

```mermaid
flowchart TB
    subgraph INPUTS["Feedback & Agent Surfaces"]
      W["Web App with @openfeedback/widget\n(ForensicRingBuffer + data-feedback-mask)"]
      CA["Coding Agents\n(Antigravity, Claude Code, Codex, Cursor, Windsurf, Copilot, Gemini CLI)"]
      PA["Personal / Messaging Agents\n(Meta Muse on WhatsApp, Claude, ChatGPT)"]
    end

    subgraph CORE["OpenFeedback Server (@openfeedback/server — Hono Web Standards)"]
      direction TB
      ING["POST /v1/feedback\n(X-OpenFeedback-Key)"]
      BOOT["POST /mcp/onboarding\n(start -> verify -> check_health)"]
      MCP["POST /mcp\n(Stateless Streamable HTTP 2026-07-28)"]
      AUTH["OAuth 2.1 PKCE + RFC 7591 DCR\n(/.well-known/*, /oauth/*)"]
      SEC["Security Pipeline\nPII Scrubber + OWASP MCP06 Firewall"]
      ING --> SEC
      MCP --> SEC
    end

    subgraph STORAGE["Pluggable Persistence & Email"]
      DB[("StorageAdapter\nCloudflare D1 / SQLite / Memory")]
      MAIL["EmailAdapter\nConsole (dev) / Resend / Custom SMTP"]
    end

    W --> ING
    CA --> BOOT
    CA --> MCP
    PA --> BOOT
    PA --> MCP
    CA -.-> AUTH
    PA -.-> AUTH

    SEC --> DB
    BOOT --> DB
    BOOT --> MAIL
```

---

## 3. Multi-Cloud Runtime Adapters

A single Hono application (`packages/server/src/app.ts`) runs natively across four targets without rewriting business logic:

| Target | Entrypoint | Config File | Recommended Storage |
| :--- | :--- | :--- | :--- |
| **Cloudflare Workers** | `packages/server/src/adapters/cloudflare.ts` | `packages/server/wrangler.jsonc` | Cloudflare D1 (`D1DrizzleStorageAdapter`) |
| **Vercel** | `packages/server/src/adapters/vercel.ts` | `packages/server/vercel.json` | External Postgres / LibSQL |
| **AWS Lambda (HTTP API)** | `packages/server/src/adapters/aws.ts` | `packages/server/template.yaml` | External Postgres / RDS / LibSQL |
| **Docker / OpenShip / Node** | `packages/server/src/adapters/node.ts` | `Dockerfile` + `docker-compose.yml` | Local SQLite / Postgres |

---

## 4. Security Boundaries (OWASP MCP06 & Privacy)

1. **Client + Server PII Scrubbing:** Sensitive fields are masked in the browser (`data-feedback-mask`) and re-scrubbed deterministically on the server (email, CPF, CNPJ, phone, cards, JWT/Bearer tokens).
2. **OWASP MCP06 Prompt Injection Firewall:** Every untrusted feedback summary is scored (`0..100`). Payloads with `riskScore >= 50` are quarantined and injection directives are replaced with `[BLOCKED_MCP06_INSTRUCTION]` before reaching any coding agent.
3. **Strict Anonymization for External Agents:** `list_friction_clusters` exposes only `STRICT_ANONYMIZED_AGGREGATE` data (zero PII).
4. **Human-in-the-Loop Handoffs (`AgentHandoffEnvelope`):** Email verification, OAuth 2.1 consent, and outbound loop-closure drafts (`draft_loop_closure`) explicitly pause and guide the agent to request human confirmation outside the LLM context.
