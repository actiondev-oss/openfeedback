# Future Specs (`docs/rfcs/future/`) — Pós-MLP

> **Regra de Corte (MLP vs. Futuro):** Este diretório (mantido na branch `docs/future-specs`) guarda especificações de evolução **pós-v1** para que possamos pesquisar, desenhar e maturar ideias sem inflar o **MLP (Minimum Lovable Product)** da primeira versão funcional.

---

## Fronteira Clara: MLP v1 vs. Futuro

| Escopo | O que entra no **MLP v1 (Versão Funcional Mínima Amável)** | O que fica em **Future Specs (Pós-MLP)** |
| :--- | :--- | :--- |
| **Ingestão & Captura** | Widget Shadow DOM + `ForensicRingBuffer` + `POST /v1/feedback` + `submit_feedback` (MCP) | Captura multimodal de screenshot no R2 com TTL + classificação visual automática |
| **Segurança & Identidade** | PII Scrubber duplo + Firewall determinístico OWASP MCP06 + OAuth 2.1 PKCE + RFC-0002 (`identified` / `pseudonymous` / `anonymous` + `restricted_compliance`) | Segunda camada semântica de anti-injection e compliance via **System 1 Decision Models** |
| **Persistência & Deploy** | Monolito All-in-One (`:8787`), SQLite WAL auto-migrate + `/widget.js` + Painel Web embarcado (`packages/app`) com Setup/Auth, Métricas e Clusters | Scale-out Postgres multi-réplica + fila distribuída `SKIP LOCKED` |
| **Inteligência & Automação** | Clusterização determinística + MCP para agentes de código (Antigravity/Claude/Cursor) + `draft_loop_closure` | **System 1 Classifier Worker** (Clef-flash / Jev / Gemini Decisions / Laya-ONNX) + **Sleep Agent (RFC-0003)** + Compilador de Regras em Linguagem Natural |
| **Canais & Negócio** | Fechamento de ciclo manual (rascunho + aprovação humana) | Gateway gerenciado WhatsApp Business API, Billing (Stripe/NFS-e), SSO/SAML, A2A |

---

## Índice de Future Specs

| Spec | Título | Status | Dependência para promover ao `develop` |
| :---: | :--- | :---: | :--- |
| **[F-0007](./0007-system1-classifier-worker.md)** | System 1 Low-Cost Classifier Background Worker (`Clef-flash`, `Jev`, `Gemini Decisions`, `Laya` & Local ONNX) | **Draft (Research)** | MLP v1 rodando em produção + primeiros 5 usuários validados |
