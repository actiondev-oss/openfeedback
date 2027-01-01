> **Idioma:** [English (`en-US`)](../en/architecture.md) | **Português (`pt-BR`)**

# Especificação de Produto e Arquitetura — OpenFeedback

> **Nome Oficial:** **OpenFeedback** (`github.com/actiondev-oss/openfeedback`, pacotes `@openfeedback/*` e `openfeedback-mcp`)  
> **Status:** v0.2 (Arquitetura Multi-Cloud + MCP Bidirecional travada)  
> **Licença do Núcleo:** MIT (máxima adoção e zero fricção jurídica)
> **Targets de Deploy Nativos:** Cloudflare Workers (D1), Vercel, AWS Lambda (SAM), Docker / OpenShip

---

## 1. Posicionamento e ICP (Público-Alvo Inicial)

Para evitar diluição de escopo no MVP, o projeto adota a estratégia **Global no Core, Brasil no Go-to-Market**:

* **Beachhead (ICP inicial):** Times de produto, startups/SaaS, e-commerces com time técnico e agências/estúdios digitais que:
  1. Já usam agentes de código (**Google Antigravity, Claude Code, OpenAI Codex, Cursor, Windsurf, GitHub Copilot, Gemini CLI** ou qualquer agente compatível com MCP);
  2. Atendem ou se relacionam com clientes no **WhatsApp** (ou querem conectar ao **Meta Muse**);
  3. Precisam de uma alternativa aberta, leve e segura a ferramentas caras de ticket/feedback.
* **Estratégia de Idioma:** Repositório, código e documentação principal em **inglês** (alcance global no GitHub/Product Hunt), com guias e caso de uso estrela em **português** para **Meta Muse + WhatsApp + LGPD**.

---

## 2. Arquitetura de 3 Camadas + MCP Bidirecional

### Camada 1: Captura (Dois Canais Nativos)

#### Canal A — Web Component (`@feedback-mcp/widget`)
* Independente de framework (Shadow DOM, meta **≤ 25 KB gzipped**).
* **Privacidade por padrão:** mascaramento automático de inputs sensíveis (`password`, cartões, CPF/e-mail por regex) e suporte a atributo HTML `data-feedback-mask` **antes de sair do navegador**.
* **Contexto estruturado para agentes:**
  * Seletor CSS + XPath + trecho de texto do elemento alvo;
  * URL sanitizada (sem query params sensíveis), viewport, user-agent;
  * Últimos erros de console/rede sanitizados;
  * Captura visual opcional com destaque (highlight) e borrão manual (blackout).
* **Identity Stitching opcional:** permite associar um identificador externo do usuário + flag explícita de `opt_in_followup` (para fechamento de ciclo via WhatsApp/e-mail em conformidade com a LGPD).

#### Canal B — Envio Direto via MCP (`submit_feedback`)
* **O grande diferencial de aderência:** qualquer cliente com suporte a MCP (**Meta Muse no WhatsApp, Claude, ChatGPT, Antigravity, agentes de suporte ou CLI**) pode registrar feedback estruturado diretamente na conversa, sem abrir formulário ou sair do fluxo.
* Aceita payload estruturado: `summary`, `category` (`bug | ux_friction | feature_request | praise`), `severity`, `channel` (`whatsapp_muse | web | ide | api`), `context_metadata` e `user_ref` opcional.
* Passa exatamente pelo mesmo pipeline de sanitização de PII, deduplicação e clusterização que o widget web.

---

### Camada 2: Core de Ingestão, Privacidade e Triagem
* **PII Scrubbing duplo:** sanitização no cliente (widget) + sanitização determinística no servidor (para entradas via MCP/API).
* **Retenção automática (LGPD):** TTL configurável de **30 a 90 dias** para evidências brutas e screenshots.
* **Deduplicação e Clusterização:** agrupa relatos semanticamente parecidos em *Friction Clusters* (evitando inchaço de backlog e reduzindo triagem manual).
* **Separação estrita de dados (Defesa OWASP MCP06):**
  * Metadados confiáveis (telemetria, contagem, URLs sanitizadas, status) separados de texto não confiável vindo do usuário.
  * Modo **Anonimizado Estrito** para consumidores externos como o Meta Muse (nunca envia PII nem relatos brutos sensíveis — apenas resumos agregados).

---

### Camada 3: Servidor MCP Stateless (Especificação `2026-07-28`)
* Transporte **Streamable HTTP** + **OAuth 2.1** (pronto para conectar em *Configurações > Conectores > Adicionar conector personalizado* no Meta Muse, além de Antigravity/Claude/Cursor).
* **Conjunto enxuto de 5 tools** (evitando inchaço de contexto/tokens):

| Tool MCP | Direção | Escopo OAuth | Quem usa | Descrição |
| :--- | :--- | :--- | :--- | :--- |
| `submit_feedback` | Escrita (Ingestão) | `feedback:write` | Meta Muse, Chatbots, IDEs, Agentes de Suporte | Registra um novo feedback estruturado com contexto e metadados sanitizados. |
| `list_friction_clusters` | Leitura (Agregada) | `feedback:read` | Meta Muse (Gestor), Antigravity, PMs | Lista os principais clusters de atrito por período/severidade **sem PII**. |
| `get_cluster_context` | Leitura (Técnica) | `feedback:read_technical` | Google Antigravity, Cursor, Devs | Retorna evidências técnicas (DOM/XPath, erros de console, exemplos sanitizados) para diagnóstico e Design Sprint. |
| `draft_loop_closure` | Rascunho (Sem disparo) | `feedback:draft` | Meta Muse, PMs, Suporte | Gera rascunho de retorno ao cliente validando janela de 24h do WhatsApp / templates e regras de opt-in. **Não envia sem aprovação humana.** |
| `update_cluster_status` | Escrita (Estado) | `feedback:manage` | Antigravity, PMs | Atualiza status (`open`, `in_sprint`, `resolved`, `wont_fix`) e vincula link de PR/commit. |

> **Regra de Segurança (Menor Privilégio):** Nenhuma tool MCP dispara mensagens reais no WhatsApp ou altera código em produção de forma autônoma. O envio ao cliente exige aprovação explícita fora do LLM (ex: Sentinel do Muse ou confirmação no dashboard/webhook).

---

## 3. Modelo de Negócio (Open Source Sustentável)

| Camada | Oferta | Monetização |
| :--- | :--- | :--- |
| **Núcleo Open Source (MIT)** | Widget + Core API + Servidor MCP Bidirecional + Docker / Deploy 1-clique | **Gratuito** (distribuição, autoridade e adoção bottom-up) |
| **Setup / Implementação (Fase 1)** | Instalação guiada + integração Antigravity/Meta Muse + 1º Sprint Agêntico | **Serviço produtizado** (R$ 6k–15k/setup) para caixa imediato e validação |
| **Managed Cloud (Fase 2)** | Hospedagem pronta em 2 min, OAuth 2.1 pré-configurado pro Muse, clusterização com IA incluída e retenção LGPD automática | **SaaS Mensal** (Free / Pro US$ 29–49 / Team US$ 149+) |
| **WhatsApp Bridge & Enterprise (Fase 3)** | Otimização de balões/janela 24h do WhatsApp, Firewall OWASP MCP06, SSO/SAML, RBAC e DPA LGPD assinado | **Add-on / Contratos anuais B2B** |

---

## 4. Experiência Completa de Produto Pequeno (Open Source Flagship da AD)

O projeto será publicado como um **projeto Open Source oficial da ActionDev**, sob uma **GitHub Organization dedicada da AD**, entregando a experiência completa de um produto maduro mesmo sendo propositalmente enxuto:

1. **GitHub Organization da ActionDev (`github.com/actiondev-oss`):**
   * Repositório principal em licença **MIT** com `README.md` de alto nível, `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md` (política OWASP MCP06 / divulgação responsável) e templates de Issues/PRs.
   * **GitHub Wiki de Uso:** Receitas práticas passo a passo (instalação do widget, conexão no Antigravity, conexão no Meta Muse/WhatsApp, self-host via Docker/Cloudflare).
2. **Landing Page (padrão Impeccable da AD):**
   * Explica a **Tese** visualmente (do Design Sprint agêntico ao ciclo fechado via MCP bidirecional).
   * **Demo interativa ao vivo na própria página:** o visitante testa o Widget e vê o payload sanitizado + resposta MCP em tempo real.
   * Links diretos para GitHub, Docs, Quickstart e Tese completa.
3. **Documentação Técnica (`/docs`) e FAQ (`/faq`):**
   * **Docs:** Quickstart em 3 minutos, referência das 5 tools MCP, guia de privacidade/LGPD (`data-feedback-mask` + TTL), guia de deploy 1-clique.
   * **FAQ estratégico:** Responde diretamente as dúvidas reais de adoção (diferença para Formbricks/Sentry, proteção contra treinamento/Interests do Meta Muse, custos de balão no WhatsApp, por que MIT, como rodar 100% local).
4. **Estratégia de Domínio & Incubação na AD:**
   * **Fase de Incubação (Fases 0–2):** Hospedado sob subdomínio da **ActionDev** (ex: `feedback.<dominio-ad>` para LP/Docs/Widget e `feedback.<dominio-ad>/mcp` para o endpoint Streamable HTTP + OAuth 2.1), usando **Cloudflare** + **OpenShip** / **Workers** em conformidade com `knowledge/security-cookbook.md`.
   * **Dogfooding imediato:** Rodando no próprio **AD 2027** (reforçando a tese da AD de **"Bring Your Own AI" via MCP**).
   * **Graduação para Domínio Próprio (Fase 3+):** Todo o servidor MCP e o fluxo **OAuth 2.1** (`PUBLIC_BASE_URL`, `OAUTH_ISSUER`) 100% parametrizados por ambiente, permitindo migrar para domínio próprio (`.dev` / `.sh`) sem retrabalho.

---

## 5. Decisões em Aberto (Para definir na Fase 0)

1. **Nome do projeto (Naming) e Domínio futuro:** Escolher um nome curto e memorável com disponibilidade no GitHub, npm e domínio (`.dev` / `.sh` / `.io`).
2. **Subdomínio provisório na AD:** Definir qual subdomínio exato será usado na incubação (ex: `feedback.<dominio-ad>` ou `<codinome>.<dominio-ad>`).
3. **Stack do Core/MCP:** TypeScript full-stack (ex: **Hono + Cloudflare Workers/D1** ou **Hono/Node + SQLite/Postgres via OpenShip/Docker** — idealmente portátil entre ambos).
4. **Estratégia de Screenshot no Widget:** Captura via DOM snapshot + `modern-screenshot` (leve e sem popup do SO) como complemento opcional ao contexto estruturado.
5. **Primeiro Demo Ponta-a-Ponta:** Usar o próprio **AD 2027** (ou mini-app de exemplo) onde o vídeo/demo mostra o ciclo completo:
   * Usuário reporta bug (pelo Widget *e* por conversa via MCP) ->
   * Antigravity lê via MCP, entende o DOM e gera o fix ->
   * Gestor pergunta ao Meta Muse no WhatsApp e aprova o fechamento do ciclo.

