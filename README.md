# OpenFeedback

> **Open-source (MIT) contextual feedback layer with bidirectional MCP — connecting users (Web Widget & Meta Muse/WhatsApp, Claude, ChatGPT) to any engineering agent (Google Antigravity, Claude Code, OpenAI Codex, Cursor, Windsurf, GitHub Copilot, Gemini CLI).**

[![License: MIT](https://img.shields.io/badge/License-MIT-00E676?style=flat-square)](./LICENSE)
[![MCP Spec](https://img.shields.io/badge/MCP-2026--07--28%20Stateless-18E2F5?style=flat-square)](https://modelcontextprotocol.io)
[![Deploy Anywhere](https://img.shields.io/badge/Deploy-Cloudflare%20%7C%20Vercel%20%7C%20AWS%20%7C%20Docker%2FOpenShip-FF1476?style=flat-square)](#deploy-anywhere)

---

## Foundation Docs (`en-US` / `pt-BR`)

| Document | English (`en-US`) | Português (`pt-BR`) |
| :--- | :--- | :--- |
| **Reference Thesis** | [`docs/en/thesis.md`](./docs/en/thesis.md) | [`docs/pt-br/thesis.md`](./docs/pt-br/thesis.md) |
| **Product & Architecture** | [`docs/en/architecture.md`](./docs/en/architecture.md) | [`docs/pt-br/architecture.md`](./docs/pt-br/architecture.md) |
| **Open-Source Topology** | [`docs/en/topology.md`](./docs/en/topology.md) | [`docs/pt-br/topology.md`](./docs/pt-br/topology.md) |
| **RFCs & Technical Specs** | [`docs/rfcs/README.md`](./docs/rfcs/README.md) | [`docs/rfcs/README.md`](./docs/rfcs/README.md) |
| **Execution Roadmap** | [`docs/en/roadmap.md`](./docs/en/roadmap.md) | [`docs/pt-br/roadmap.md`](./docs/pt-br/roadmap.md) |

## Why OpenFeedback?

Static feedback forms and manual ticket queues were built for a screen-only, human-only world. When engineering teams ship fixes with coding agents (**Google Antigravity**, **Claude Code**, **OpenAI Codex**, **Cursor**, **Windsurf**, **GitHub Copilot**, **Gemini CLI**) and customers interact via personal agents (**Meta Muse on WhatsApp**, **Claude**, **ChatGPT**), the real bottleneck is **structured, private, portable context**.

**OpenFeedback makes MCP bidirectional:**
1. **Capture via Web Component** (`@openfeedback/widget`): Zero-deps Shadow DOM element picker capturing CSS selector, XPath, console errors, and automatic local PII masking (`data-feedback-mask`).
2. **Capture via MCP** (`submit_feedback`): Any user or agent in **Meta Muse (WhatsApp)**, Claude, ChatGPT, or an IDE can submit feedback directly in conversation.
3. **Close the loop safely**:
   - **Engineering agents** call `get_cluster_context` (with explicit OWASP MCP06 untrusted-input separation).
   - **Business agents (Meta Muse)** call `list_friction_clusters` (strictly anonymized, zero PII) and `draft_loop_closure` (human-in-the-loop draft respecting WhatsApp's 24h service window).

---

## The 5 Bidirectional MCP Tools

| Tool | Direction | Purpose |
| :--- | :--- | :--- |
| `submit_feedback` | Write (Ingestion) | Submit structured feedback directly from any MCP client (Meta Muse, Claude, IDEs). |
| `list_friction_clusters` | Read (Anonymized) | Aggregated friction clusters with **zero PII** — safe for external personal agents. |
| `get_cluster_context` | Read (Technical) | DOM/XPath anchors, console errors, and OWASP MCP06-tagged user reports for coding agents. |
| `draft_loop_closure` | Draft (Safe) | Generates a follow-up draft with WhatsApp 24h CSW check. **Never sends autonomously.** |
| `update_cluster_status` | Write (Lifecycle) | Moves a cluster to `in_sprint` / `resolved` and attaches PR/commit evidence. |

---

## Quickstart (Local)

```bash
pnpm install
pnpm build
pnpm test
pnpm dev
```

- Health check: `GET http://localhost:8787/health`
- OAuth 2.1 Protected Resource Metadata: `GET http://localhost:8787/.well-known/oauth-protected-resource`
- Widget ingestion: `POST http://localhost:8787/v1/feedback`
- Bidirectional MCP endpoint: `POST http://localhost:8787/mcp`

---

## Deploy Anywhere

OpenFeedback's server is built on Web Standards (**Hono**), shipping with ready-to-use adapters:

| Target | Entrypoint / Config |
| :--- | :--- |
| **Cloudflare Workers** | `packages/server/src/adapters/cloudflare.ts` + `packages/server/wrangler.jsonc` |
| **Vercel** | `packages/server/src/adapters/vercel.ts` + `packages/server/vercel.json` |
| **AWS Lambda (SAM)** | `packages/server/src/adapters/aws.ts` + `packages/server/template.yaml` |
| **Docker / OpenShip** | `Dockerfile` + `docker-compose.yml` (`packages/server/src/adapters/node.ts`) |

---

## Security & Privacy (OWASP MCP06 + LGPD)

- **Double PII Scrubbing:** Client-side `data-feedback-mask` + deterministic server-side scrubbing (email, CPF, CNPJ, phone, cards, JWT/Bearer tokens).
- **Automatic TTL:** Configurable 30–90 day retention (`RETENTION_DAYS`).
- **OWASP MCP06 Defense:** Strict separation between trusted telemetry and untrusted user text, plus least-privilege draft-only communication tools.

See [`SECURITY.md`](./SECURITY.md) for details.

---

## License

MIT © [ActionDev Open Source](https://github.com/actiondev-oss)
