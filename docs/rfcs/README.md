# OpenFeedback RFCs & Technical Specifications (`docs/rfcs/`)

Following standard open-source engineering practice (Rust, MCP, Kubernetes, React), **specifications live separately from executable code**:

- **`docs/rfcs/`** — The *why*, threat model, contracts, and architectural decisions (**Product RFCs**). Each RFC carries an explicit lifecycle status (`Draft` → `Accepted` → `Implemented` → `Superseded`) and links directly to the code that implements it.
- **`packages/*`** — The *how* (executable source code, Zod schemas, migrations, and automated tests).
- **`RELEASING.md`** — Release engineering, npm/`pnpm` publishing, and GHCR Docker image delivery.

---

## Complete End-to-End Product Map (RFC-0001 → RFC-0006)

| RFC | Pillar / Scope | Status | Code Reference |
| :---: | :--- | :---: | :--- |
| **[RFC-0001](./0001-agent-native-onboarding-handoff.md)** | Multi-Tenant Auto-Setup (`/mcp/onboarding`) & `AgentHandoffEnvelope` | **Implemented** | `packages/mcp-schema/src/onboarding.ts`, `packages/server/src/onboarding/service.ts`, `packages/db/src/schema.ts` |
| **[RFC-0002](./0002-identity-anonymity-and-sensitive-channels.md)** | Identity Modes (`identified`, `pseudonymous`, `anonymous`) & Sensitive Compliance Channels | **Implemented** | `packages/mcp-schema/src/index.ts`, `packages/server/src/security/sensitivity-classifier.ts`, `packages/server/src/mcp/handler.ts`, `packages/server/src/storage/sqlite.ts` |
| **[RFC-0003](./0003-sleep-agent-byollm-finops-and-routing.md)** | `OpenFeedbackSleepHarness`, BYO-LLM, Daily FinOps & Natural-Language Routing Rules | **Accepted** | *Wave 2* |
| **[RFC-0004](./0004-forensic-capture-and-headless-widget.md)** | Forensic Context Capture (`ForensicRingBuffer`, Highlight/Blackout, Voice & Headless API) | **Partially Implemented** | `packages/widget/src/forensics.ts`, `packages/widget/src/index.ts` |
| **[RFC-0005](./0005-security-owasp-mcp06-and-oauth21.md)** | Security & Privacy (Double PII Scrubbing, OWASP MCP06 Firewall, OAuth 2.1 PKCE + DCR, LGPD TTL) | **Implemented** | `packages/server/src/privacy/pii-scrubber.ts`, `packages/server/src/security/prompt-firewall.ts`, `packages/server/src/auth/oauth21.ts` |
| **[RFC-0006](./0006-all-in-one-monolith-and-metrics-api.md)** | All-in-One Self-Host Monolith (Embedded `packages/app` Panel, SQLite + Optional Postgres, Human Auth & 4-Pillar Metrics API) | **Implemented** | `packages/app/src/app.ts`, `packages/server/src/auth/human-auth.ts`, `packages/server/src/storage/sqlite.ts`, `packages/server/src/app.ts` |
| **[RFC-0007](./0007-agent-discovery-mcp-card-and-indexnow.md)** | Agent Discovery (`GET /mcp`, `initialize.instructions`, Server Card, `/llms.txt`), Public Intake MCP & Opt-In Auto-IndexNow.org | **Implemented** | `packages/server/src/discovery/index.ts`, `packages/server/src/mcp/handler.ts`, `packages/server/src/app.ts` |

---

## Implementation Order (One RFC at a Time)

1. **RFC-0001** *(Done)* + **RFC-0005** *(Done)* + **RFC-0004 Core** *(Done)* — Core engine, forensic ring buffer, security firewall, OAuth 2.1 PKCE, and D1 persistence.
2. **RFC-0002** *(Wave 1)* — Identity modes (`identified` / `pseudonymous` / `anonymous`), `IDENTITY_CONSENT_REQUIRED` handoff, `check_feedback_status` blind protocol, and `restricted_compliance` isolation.
3. **RFC-0006** *(Wave 1)* — All-in-One Self-Host Monolith: SQLite WAL (auto-migrate) + optional Postgres, first-boot Admin Auth + HttpOnly sessions, 4-pillar Metrics & Dashboard API (`/v1/metrics/*`, `/v1/clusters/*`, `/v1/projects/*`), embedded `/widget.js`, and React+Vite+Tailwind `packages/app` inside one Docker image.
4. **RFC-0003** *(Wave 2)* — `OpenFeedbackSleepHarness` (Vercel AI SDK BYO-LLM, AES-256-GCM key encryption, `TokenBudgetGuard`, `actionable_people`, and compiled `routing_rules`).
