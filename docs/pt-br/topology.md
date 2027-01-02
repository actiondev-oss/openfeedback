> **Idioma:** [English (`en-US`)](../en/topology.md) | **Português (`pt-BR`)**

# Arquitetura & Topologia Open Source (Self-Host)

Este documento descreve a **arquitetura 100% Open Source (MIT)** do **OpenFeedback** — projetada para rodar na sua própria infraestrutura em **Cloudflare Workers**, **Vercel**, **AWS Lambda** ou **Docker / OpenShip**.

---

## 1. Fronteira dos Pacotes no Monorepo

| Pacote | Responsabilidade |
| :--- | :--- |
| **`@openfeedback/mcp-schema`** | Contratos Zod compartilhados das 5 tools MCP operacionais, 3 tools de onboarding bootstrap, telemetria forense e `AgentHandoffEnvelope`. |
| **`@openfeedback/db`** | Schema multi-tenant em Drizzle ORM (compatível com SQLite / Cloudflare D1) e migrations SQL (`drizzle/`). |
| **`@openfeedback/widget`** | Web Component zero-deps em Shadow DOM (`<open-feedback>`) com `ForensicRingBuffer` (`fetch` traces sanitizados, erros de runtime, breadcrumbs de interação, DOM/XPath + `computedStyles`, `data-feedback-mask`). |
| **`@openfeedback/server`** | Núcleo **Hono** (Web Standards): PII Scrubber, Firewall OWASP MCP06, OAuth 2.1 PKCE (`S256`) + RFC 7591 DCR, `/mcp`, `/mcp/onboarding`, `/v1/metrics/*`, `/v1/clusters/*`, `/widget.js` e adapters multi-cloud (incluindo SQLite persistente no Docker). |
| **`@openfeedback/app`** *(RFC-0007)* | Painel Web embarcado no mesmo monorepo e imagem Docker (Dashboard de Métricas, Triagem de Clusters, `/onboarding`, `/oauth/authorize` e `/settings`) servido na raiz (`/`) pelo Hono. |

---

## 2. Topologia de Referência Open Source

```mermaid
flowchart TB
    subgraph INPUTS["Superficies de Entrada"]
      W["Site / App com @openfeedback/widget\n(ForensicRingBuffer + data-feedback-mask)"]
      CA["Agentes de Codigo\n(Antigravity, Claude Code, Codex, Cursor, Windsurf, Copilot, Gemini CLI)"]
      PA["Agentes Pessoais / Mensageria\n(Meta Muse no WhatsApp, Claude, ChatGPT)"]
    end

    subgraph CORE["Servidor OpenFeedback (@openfeedback/server — Hono Web Standards)"]
      direction TB
      ING["POST /v1/feedback\n(X-OpenFeedback-Key)"]
      BOOT["POST /mcp/onboarding\n(start -> verify -> check_health)"]
      MCP["POST /mcp\n(Stateless Streamable HTTP 2026-07-28)"]
      AUTH["OAuth 2.1 PKCE + RFC 7591 DCR\n(/.well-known/*, /oauth/*)"]
      SEC["Pipeline de Seguranca\nPII Scrubber + Firewall OWASP MCP06"]
      ING --> SEC
      MCP --> SEC
    end

    subgraph STORAGE["Persistencia & E-mail Plugaveis"]
      DB[("StorageAdapter\nCloudflare D1 / SQLite / Memory")]
      MAIL["EmailAdapter\nConsole (dev) / Resend / SMTP"]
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

## 3. Adapters Multi-Cloud

Uma única aplicação Hono (`packages/server/src/app.ts`) roda nativamente em quatro destinos sem reescrever regra de negócio:

| Destino | Entrypoint | Arquivo de Config | Banco Recomendado |
| :--- | :--- | :--- | :--- |
| **Cloudflare Workers** | `packages/server/src/adapters/cloudflare.ts` | `packages/server/wrangler.jsonc` | Cloudflare D1 (`D1DrizzleStorageAdapter`) |
| **Vercel** | `packages/server/src/adapters/vercel.ts` | `packages/server/vercel.json` | Postgres externo / LibSQL |
| **AWS Lambda (HTTP API)** | `packages/server/src/adapters/aws.ts` | `packages/server/template.yaml` | Postgres externo / RDS / LibSQL |
| **Docker / OpenShip / Node** | `packages/server/src/adapters/node.ts` | `Dockerfile` + `docker-compose.yml` | SQLite local / Postgres |

---

## 4. Fronteiras de Segurança (OWASP MCP06 & Privacidade)

1. **PII Scrubbing Duplo (Cliente + Servidor):** Campos sensíveis são mascarados no navegador (`data-feedback-mask`) e re-sanitizados no servidor (e-mail, CPF, CNPJ, telefone, cartões, JWT/Bearer tokens).
2. **Firewall OWASP MCP06 (Prompt Injection):** Todo texto não confiável recebe `riskScore` (`0..100`). Payloads com `>= 50` entram em quarentena e instruções maliciosas são substituídas por `[BLOCKED_MCP06_INSTRUCTION]` antes de chegar a qualquer agente.
3. **Anonimização Estrita para Agentes Externos:** `list_friction_clusters` retorna exclusivamente `STRICT_ANONYMIZED_AGGREGATE` (zero PII).
4. **Passagem de Bastão Humana (`AgentHandoffEnvelope`):** Confirmação de e-mail, consentimento OAuth 2.1 e rascunhos de retorno (`draft_loop_closure`) pausam explicitamente e orientam o agente a pedir aprovação humana fora do contexto do LLM.
