> **Idioma:** [English (`en-US`)](../en/roadmap.md) | **Português (`pt-BR`)**

# Roadmap de Execução — Do Zero ao Produto Palpável

> **Meta:** Sair de uma tese sólida para um **projeto Open Source funcional, demonstrável ponta a ponta** e pronto para atrair usuários, comunidade e primeiros clientes — provando execução completa (produto + arquitetura + código + integrações reais).

---

## Fase 0: Fundações, Org AD e Recorte (Semana 1)
*Objetivo: Travar decisões técnicas, criar a casa oficial da ActionDev no GitHub e estruturar o monorepo.*

- [x] **Criar GitHub Organization da ActionDev (`github.com/actiondev-oss`)** com logo V1 (Era AD 2027).
- [ ] **Criar repositório `.github` da org `actiondev-oss`** (profile README oficial da org + logo + links da ActionDev).
- [ ] **Definir Nome do Projeto + Subdomínio provisório na AD** (incubar inicialmente na ActionDev com `PUBLIC_BASE_URL` / `OAUTH_ISSUER` configuráveis, já deixando o domínio próprio planejado para a Fase 3).
- [ ] **Escolher Stack do Monorepo:**
  * Sugestão enxuta e moderna (`pnpm` monorepo em TypeScript):
    * `packages/widget` — Web Component zero-deps (Shadow DOM).
    * `packages/server` — API de Ingestão + Servidor MCP Stateless (Hono + TypeScript + SQLite/Postgres via Drizzle).
    * `packages/mcp-schema` — Contratos tipados (Zod) compartilhados entre ingestão e tools MCP.
    * `apps/web` — **Landing Page (Impeccable) + Docs + FAQ + Tese** (ex: Astro + Starlight ou Astro estático na Cloudflare Pages/Workers).
    * `examples/demo-app` — App de demonstração para testar e gravar o vídeo de lançamento.
- [ ] **Definir Especificação exata das 5 Tools MCP** (inputs, outputs, erros e escopos OAuth 2.1).
- [ ] **Criar checklist de segurança OWASP MCP06 + LGPD** (regras de PII scrubbing e separação de contexto).

**Entregável palpável:** GitHub Org da AD criada, repositório inicializado (MIT, `SECURITY.md`, `CONTRIBUTING.md`), monorepo rodando localmente e especificação travada.

---

## Fase 1: MVP Core + MCP Bidirecional (Semanas 2–3)
*Objetivo: Ter o coração do sistema funcionando de ponta a ponta localmente.*

- [ ] **Banco & Ingestão (`packages/server`):**
  * Endpoints de ingestão com PII scrubbing automático e TTL configurável.
  * Agrupamento/clusterização inicial (por URL/seletor + similaridade de texto/embeddings opcionais).
- [ ] **Servidor MCP Stateless (Streamable HTTP):**
  * Implementar `submit_feedback` (escrita via MCP — *estrela do projeto*).
  * Implementar `list_friction_clusters`, `get_cluster_context`, `draft_loop_closure` e `update_cluster_status`.
  * Implementar OAuth 2.1 + modo API Key simplificado para desenvolvimento local.
- [ ] **Web Component (`packages/widget`):**
  * Botão flutuante + seleção de elemento na tela (captura CSS selector, XPath, texto e erros de console).
  * Mascaramento automático (`data-feedback-mask`) + destaque/borrão visual básico.
  * Envio para o backend com zero dependências pesadas.

**Entregável palpável:** Você consegue enviar um feedback pelo site de demo **e** por um cliente MCP (ex: Antigravity/Claude), ver ambos agrupados, e pedir para o Antigravity diagnosticar e corrigir o bug usando o contexto capturado.

---

## Fase 2: Conectando o Ecossistema Real (Semanas 4–5)
*Objetivo: Provar a tese completa conectando Antigravity + Meta Muse/WhatsApp + Deploy fácil.*

- [ ] **Deploy 1-Clique + Publicação em Subdomínio da AD:**
  * Publicar instância viva em subdomínio da **ActionDev** (via Cloudflare Workers ou OpenShip + Cloudflare Tunnel, seguindo `knowledge/security-cookbook.md`).
  * `docker-compose.yml` pronto para self-host da comunidade + endpoint HTTPS com OAuth 2.1 funcional e validado.
  * **Dogfooding no AD 2027:** instalar o widget no site da ActionDev e conectar o endpoint MCP.
- [ ] **Integração Real com Meta Muse (WhatsApp):**
  * Conectar o servidor MCP remoto no Meta Muse.
  * Validar os 2 fluxos no WhatsApp:
    1. **Entrada:** Enviar um feedback direto pela conversa via `submit_feedback`.
    2. **Saída:** Gestor consultar os 3 maiores atritos da semana (anonimizados) e gerar rascunho de fechamento de ciclo (`draft_loop_closure`).
- [ ] **Mini Dashboard Web (Opcional / Enxuto):**
  * Tela simples para visualizar clusters, aprovar rascunhos de retorno e gerenciar chaves/OAuth.

**Entregável palpável:** Demo real gravada em vídeo (2 a 3 minutos) mostrando o ciclo completo: **Captura (Web + MCP) -> Triagem/Anonimização -> Fix no Antigravity -> Consulta e Fechamento no Meta Muse/WhatsApp**.

---

## Fase 3: Experiência Completa (LP + Docs + Wiki + FAQ) & Lançamento (Semana 6)
*Objetivo: Entregar a experiência completa de um produto pequeno de alto nível, validar com 5 usuários reais e lançar pela Org da ActionDev.*

- [ ] **Landing Page + Docs + FAQ + Tese (`apps/web`):**
  * **Landing Page (padrão Impeccable):** narrativa clara da tese + widget rodando ao vivo na própria página (demo interativa) + diagrama MCP bidirecional.
  * **Docs:** Quickstart em 3 minutos, referência das 5 tools MCP, guia Antigravity, guia Meta Muse/WhatsApp e guia LGPD/OWASP MCP06.
  * **FAQ:** objeções reais respondidas sem rodeios (custos WhatsApp, privacidade Meta Muse, comparação com Formbricks/Sentry, licença MIT).
  * **Página da Tese:** versão web navegável da tese original da ActionDev.
- [ ] **GitHub Wiki & Polimento do Repositório (Org AD):**
  * Wiki de uso com receitas práticas + `README.md` com GIF/vídeo demo logo no topo + `CONTRIBUTING.md` + `SECURITY.md`.
- [ ] **Teste com 5 usuários reais:** 3 devs/PMs de startups + 2 gestores/founders que operam no WhatsApp. Coletar atritos usando a *própria ferramenta* (dogfooding!).
- [ ] **Lançamento Público & Case de Portfólio:**
  * Publicação no GitHub da **ActionDev**, LinkedIn (artigo técnico + vídeo da arquitetura via `writer/linkedin/`), YouTube/Reels (`writer/youtube/`), X/Twitter, TabNews e Hacker News / Product Hunt.
  * Abrir canal para os **primeiros 3–5 pilotos pagos** (setup/implementação via AD) ou lista de espera do **Managed Cloud**.

**Entregável palpável:** Projeto Open Source da ActionDev no ar com LP + Docs + Wiki + FAQ + Demo real, case completo de engenharia ponta a ponta e primeiros sinais de mercado.

