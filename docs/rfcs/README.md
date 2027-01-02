# OpenFeedback RFCs & Technical Specifications (`docs/rfcs/`)

Following standard open-source engineering practice (Rust, MCP, Kubernetes, React), **specifications live separately from executable code**:

- **`docs/rfcs/`** — The *why*, threat model, contracts, and architectural decisions (**RFCs**). Each RFC carries an explicit lifecycle status (`Draft` → `Accepted` → `Implemented` → `Superseded`) and links directly to the code that implements it.
- **`packages/*`** — The *how* (executable source code, Zod schemas, migrations, and automated tests).

---

## Complete End-to-End Product Map (RFC-0001 → RFC-0007)

| RFC | Pillar / Scope | Status | Code Reference |
| :---: | :--- | :---: | :--- |
| **[RFC-0001](./0001-agent-native-onboarding-handoff.md)** | Multi-Tenant Auto-Setup (`/mcp/onboarding`) & `AgentHandoffEnvelope` | **Implemented** | `packages/mcp-schema/src/onboarding.ts`, `packages/server/src/onboarding/service.ts`, `packages/db/src/schema.ts` |
| **[RFC-0002](./0002-identity-anonymity-and-sensitive-channels.md)** | Identity Modes (`identified`, `pseudonymous`, `anonymous`) & Sensitive Compliance Channels | **Accepted** | *Wave 1 — Next* |
| **[RFC-0003](./0003-sleep-agent-byollm-finops-and-routing.md)** | `OpenFeedbackSleepHarness`, BYO-LLM, Daily FinOps & Natural-Language Routing Rules | **Accepted** | *Wave 2* |
| **[RFC-0004](./0004-forensic-capture-and-headless-widget.md)** | Forensic Context Capture (`ForensicRingBuffer`, Highlight/Blackout, Voice & Headless API) | **Partially Implemented** | `packages/widget/src/forensics.ts`, `packages/widget/src/index.ts` |
| **[RFC-0005](./0005-security-owasp-mcp06-and-oauth21.md)** | Security & Privacy (Double PII Scrubbing, OWASP MCP06 Firewall, OAuth 2.1 PKCE + DCR, LGPD TTL) | **Implemented** | `packages/server/src/privacy/pii-scrubber.ts`, `packages/server/src/security/prompt-firewall.ts`, `packages/server/src/auth/oauth21.ts` |
| **[RFC-0007](./0007-all-in-one-monolith-and-metrics-api.md)** | All-in-One Self-Host Monolith (Embedded Panel + Persistent SQLite + Metrics & Dashboard API) | **Draft / In Progress** | `packages/server/src/storage/sqlite.ts`, `packages/server/src/app.ts`, `packages/server/src/adapters/node.ts` |

> For maintainer packaging and release engineering (`pnpm`/npm publishing & GHCR Docker), see [RELEASING.md](../../RELEASING.md).

---

## Implementation Order (One RFC at a Time)

1. **RFC-0001** *(Done)* + **RFC-0005** *(Done)* + **RFC-0004 Core** *(Done)* — Core engine, forensic ring buffer, security firewall, OAuth 2.1 PKCE, and D1 persistence.
2. **RFC-0007** *(In Progress)* — All-in-One Self-Host Monolith: persistent SQLite with auto-migrate, Metrics & Dashboard REST API (`/v1/metrics/*`, `/v1/clusters/*`, `/v1/projects/*`), embedded `/widget.js`, and unified `packages/app` panel inside the single Docker image.
3. **RFC-0002** *(Next)* — Identity modes (`identified` / `pseudonymous` / `anonymous`), `IDENTITY_CONSENT_REQUIRED` handoff, `check_feedback_status` blind protocol, and `restricted_compliance` isolation.
4. **RFC-0006** *(Next)* — Package manifests (`files`, `publishConfig`, `./headless` export) + automated `publish-npm` and `publish-ghcr` workflows in `release-please.yml`.
5. **RFC-0003** *(Wave 2)* — `OpenFeedbackSleepHarness` (Vercel AI SDK BYO-LLM, AES-256-GCM key encryption, `TokenBudgetGuard`, `actionable_people`, and compiled `routing_rules`).
