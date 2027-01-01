> **Language:** **English (`en-US`)** | [Português (`pt-BR`)](../pt-br/roadmap.md)

# Execution Roadmap — OpenFeedback

> **Goal:** Deliver a complete, small-scope open-source flagship product from zero to live multi-cloud deployment, interactive docs/LP, and 5-user real-world validation.

---

## Phase 0: Foundations, Org & Release Automation (Week 1)
- [x] Create GitHub Organization (`github.com/actiondev-oss`) + AD 2027 brand identity.
- [x] Create org profile `.github` repo and `actiondev-oss/openfeedback` (MIT, `SECURITY.md`, `CONTRIBUTING.md`).
- [x] Lock 5 bidirectional MCP tool contracts (`@openfeedback/mcp-schema`).
- [x] Configure **GitHub Flow + Conventional Commits + Google Release Please + CI**.

## Phase 1: MVP Core, Widget & Multi-Cloud Adapters (Weeks 2–3)
- [x] Build `@openfeedback/server` (Hono + PII Scrubber + TTL + Stateless MCP `2026-07-28` + OAuth 2.1 metadata).
- [x] Ship native deploy adapters for **Cloudflare Workers**, **Vercel**, **AWS Lambda (SAM)**, and **Docker / OpenShip**.
- [x] Build zero-deps Shadow DOM `@openfeedback/widget` with DOM/XPath picker and `data-feedback-mask`.
- [x] Build `apps/web` (Astro 5) with Landing Page, live PII/MCP sandbox, Docs, Thesis, and FAQ.
- [ ] Add persistent storage adapters (**Cloudflare D1**, **SQLite**, **PostgreSQL**).

## Phase 2: Live Ecosystem Integration (Weeks 4–5)
- [ ] Deploy live instance to ActionDev subdomain (`feedback.actiondev.com.br`) with HTTPS + OAuth 2.1.
- [ ] Dogfood on ActionDev's own site (**AD 2027**) and verify end-to-end flow in **Google Antigravity**.
- [ ] Connect remote MCP endpoint to **Meta Muse on WhatsApp** and validate both `submit_feedback` and anonymized `list_friction_clusters` + `draft_loop_closure`.
- [ ] Record 2–3 minute end-to-end demo video.

## Phase 3: 5-User Validation, Wiki & Public Launch (Week 6)
- [ ] Run **5-user validation** (Nielsen's rule: 3 SaaS devs/PMs + 2 WhatsApp operators) dogfooding OpenFeedback itself.
- [ ] Populate **GitHub Wiki** with practical integration recipes (en-US & pt-BR).
- [ ] Public launch across GitHub, LinkedIn, YouTube, X, TabNews, and Hacker News / Product Hunt.
- [ ] Open slots for first **3–5 paid implementation pilots** and **Managed Cloud** waitlist.
