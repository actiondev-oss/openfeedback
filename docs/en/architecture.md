> **Language:** **English (`en-US`)** | [Português (`pt-BR`)](../pt-br/architecture.md)

# Product & Architecture Specification — OpenFeedback

> **Official Name:** **OpenFeedback** (`github.com/actiondev-oss/openfeedback`, packages `@openfeedback/*`)  
> **Status:** v0.2 (Multi-Cloud + Bidirectional MCP Architecture locked)  
> **Core License:** MIT (maximum adoption, zero legal friction)  
> **Native Deploy Targets:** Cloudflare Workers, Vercel, AWS Lambda (SAM), Docker / OpenShip

---

## 1. Positioning & Initial ICP

**Strategy:** *Global at the Core, Brazil in Go-to-Market.*

* **Beachhead ICP:** Product teams, SaaS startups, tech-enabled e-commerce stores, and digital studios that:
  1. Ship code with AI coding agents (**Google Antigravity, Claude Code, OpenAI Codex, Cursor, Windsurf, GitHub Copilot, Gemini CLI**, or any MCP-compatible agent);
  2. Support or engage customers on **WhatsApp** (or plan to connect **Meta Muse**);
  3. Need a lightweight, privacy-first, open-source alternative to expensive ticket/feedback SaaS.
* **Bilingual-First:** Codebase, packages, and global docs in **English (`en-US`)** paired with full **Brazilian Portuguese (`pt-BR`)** foundation docs and WhatsApp/LGPD playbooks.

---

## 2. Three-Layer Architecture & Bidirectional MCP

### Layer 1: Dual Native Capture
* **Channel A — Web Component (`@openfeedback/widget`):**
  * Zero-dependency Shadow DOM custom element (`<open-feedback>`).
  * **Privacy by default:** automatically masks sensitive inputs (`password`, `email`, `tel`, `hidden`) and respects `data-feedback-mask` before leaving the browser.
  * Captures resilient DOM anchors (CSS selector + XPath + sanitized text excerpt), viewport, and recent console/runtime errors.
  * Optional LGPD opt-in flag (`optInFollowup`) for closed-loop customer notifications.
* **Channel B — Direct MCP Ingestion (`submit_feedback`):**
  * Any MCP-capable client (**Meta Muse on WhatsApp, Claude, ChatGPT, Antigravity, support bots, CLI**) submits structured feedback directly in conversation.
  * Flows through the exact same PII scrubbing, TTL retention, and clustering pipeline as the Web Widget.

### Layer 2: Core Ingestion, Privacy & Clustering (`@openfeedback/server`)
* **Double PII Scrubbing:** Client-side masking + deterministic server-side redaction (email, CPF, CNPJ, phone, credit cards, JWT/Bearer tokens, sensitive URL query params).
* **LGPD Automatic TTL:** Configurable 30–90 day retention (`RETENTION_DAYS`).
* **Deterministic Clustering:** Groups related reports across Web and MCP into *Friction Clusters* by category, normalized route, and DOM anchor.
* **OWASP MCP06 Defense:** Strictly isolates `trustedTelemetry` from `untrustedUserReports` and enforces `STRICT_ANONYMIZED_AGGREGATE` mode for external personal agents (Meta Muse).

### Layer 3: Stateless MCP Server (`2026-07-28`) & Multi-Cloud Adapters
* **Streamable HTTP** (`POST /mcp`) + **RFC 9728 OAuth 2.1 Protected Resource Metadata** (`/.well-known/oauth-protected-resource`), 100% parameterized via `PUBLIC_BASE_URL` and `OAUTH_ISSUER`.
* **5 Lean MCP Tools** (preventing context-window bloat):
  1. `submit_feedback` (`feedback:write`) — Bidirectional ingestion from any MCP client.
  2. `list_friction_clusters` (`feedback:read`) — Strictly anonymized aggregates (safe for Meta Muse).
  3. `get_cluster_context` (`feedback:read_technical`) — DOM/XPath, console errors, and OWASP MCP06-tagged user reports for coding agents.
  4. `draft_loop_closure` (`feedback:draft`) — Human-in-the-loop draft checking WhatsApp 24h CSW eligibility. **Never sends autonomously.**
  5. `update_cluster_status` (`feedback:manage`) — Updates lifecycle status (`open`, `in_sprint`, `resolved`, `wont_fix`) and links PR/commit URL.
* **Web-Standards Multi-Cloud Core (Hono):**
  * **Cloudflare Workers** (`adapters/cloudflare.ts` + `wrangler.jsonc`)
  * **Vercel** (`adapters/vercel.ts` + `vercel.json`)
  * **AWS Lambda / HTTP API** (`adapters/aws.ts` + `template.yaml`)
  * **Docker / OpenShip** (`adapters/node.ts` + `Dockerfile` + `docker-compose.yml`)

---

## 3. Sustainable Open-Source Business Model

| Tier | Offering | Revenue Model |
| :--- | :--- | :--- |
| **Open Source Core (MIT)** | Widget + Core API + Bidirectional MCP Server + Multi-Cloud Deploy Templates | **Free** (adoption, trust, bottom-up distribution) |
| **Productized Implementation (Phase 1)** | Guided setup + Antigravity/Meta Muse integration + first Agentic Design Sprint | **Fixed-fee Setup** (immediate cash flow & validation) |
| **Managed Cloud (Phase 2)** | 2-minute hosted deploy, turnkey OAuth 2.1 for Meta Muse, managed AI clustering, automatic LGPD retention | **Monthly SaaS** (Free / Pro / Team) |
| **WhatsApp Bridge & Enterprise (Phase 3)** | 24h CSW & bubble-cost optimization, OWASP MCP06 firewall, SSO/SAML, RBAC, signed LGPD DPA | **Add-on / Annual B2B Contracts** |
