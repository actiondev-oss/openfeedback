# OpenFeedback — Playbook de Setup para Agentes de IA (`AGENT_SETUP`)

> Leia este guia quando um humano pedir para você (qualquer agente de código ou pessoal: Antigravity, Claude Code, Codex, Cursor, Windsurf, GitHub Copilot, Gemini CLI, ChatGPT, Meta Muse) configurar o **OpenFeedback** no projeto dele.

---

## Regras Fundamentais (Leia Antes de Executar)

1. **Nunca invente credenciais nem senhas.** A criação da conta/projeto exige uma confirmação rápida do e-mail do humano (código OTP de 6 dígitos ou Magic Link).
2. **Nunca peça a senha do painel no chat.** Após verificar o e-mail no onboarding, entregue ao humano o link de uso único `panelActivationUrl` para que ele defina a senha diretamente no navegador.
3. **Respeite o `AgentHandoffEnvelope`.** Sempre que `/mcp/onboarding` retornar `handoff.state === "NEEDS_HUMAN_ACTION"`, repasse `handoff.agentNextStep.tellHuman` ao humano e aguarde a resposta.

---

## Passo a Passo do Setup Autônomo

Considere `BASE_URL` como a URL da instância OpenFeedback rodando (ex.: `http://localhost:8787` ou `https://feedback.suaempresa.com.br`).

### Passo 1 — Inspecionar o Projeto Local
Leia `package.json`, configurações do framework ou HTML principal para inferir:
- `orgName` (nome da organização/empresa)
- `projectName` (nome do site ou app)
- `siteOrigin` (domínio de produção ou local, ex.: `https://suaempresa.com.br`)

Pergunte ao humano **apenas** o que faltar — normalmente o **e-mail** para confirmar a propriedade da conta.

### Passo 2 — Iniciar Onboarding via MCP Bootstrap (`POST ${BASE_URL}/mcp/onboarding`)
Chame JSON-RPC `tools/call` → `start_onboarding` (não exige token prévio):

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "start_onboarding",
    "arguments": {
      "email": "fundador@empresa.com.br",
      "orgName": "Minha Empresa",
      "projectName": "Site Principal",
      "siteOrigin": "https://minhaempresa.com.br",
      "locale": "pt-BR"
    }
  }
}
```

O servidor envia um código OTP de 6 dígitos + Magic Link para o e-mail (ou imprime no console em ambiente local) e retorna `challengeId` + `AgentHandoffEnvelope` (`EMAIL_VERIFICATION`).

### Passo 3 — Pedir o Código ao Humano e Verificar
Repasse `handoff.agentNextStep.tellHuman` ao humano. Assim que ele responder os 6 dígitos, chame `verify_onboarding`:

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "verify_onboarding",
    "arguments": {
      "challengeId": "<challengeId do passo 2>",
      "code": "123456"
    }
  }
}
```

A resposta retorna:
- `tenantId`, `projectId`, `publicWidgetKey`
- `widgetSnippet` pronto para colar no app
- `panelActivationUrl` (link de uso único no navegador para o humano definir a senha e entrar no Painel Web `/`)
- `handoff` com a URL de consentimento OAuth 2.1 (`/oauth/authorize`)

### Passo 4 — Instalar o Widget e Configurar o MCP
1. Adicione o `widgetSnippet` no layout principal do projeto (`<script type="module" src="${BASE_URL}/widget.js">` + `<open-feedback endpoint="${BASE_URL}/v1/feedback" project-key="<publicWidgetKey>"></open-feedback>`), ou instale `@openfeedback/widget` (`pnpm add @openfeedback/widget`).
2. Adicione o servidor MCP na configuração do cliente MCP (`url: "${BASE_URL}/mcp"`, `transport: "streamable-http"`).

### Passo 5 — Validar Ponta a Ponta via MCP (`submit_feedback`) e `check_setup_health`
**Sempre use MCP — não a API REST `/v1/feedback` — quando um agente enviar feedback.** Envie 1 evento de teste chamando a tool MCP `submit_feedback` em `POST ${BASE_URL}/mcp` (com header `X-OpenFeedback-Key: <publicWidgetKey>` ou pela tool MCP nativa registrada) e chame `check_setup_health(projectId)` até receber `healthy === true` (`handoff.state === "VERIFIED"`).

Por fim, entregue ao humano:
- Confirmação de que o widget e o primeiro evento foram validados;
- O link **`panelActivationUrl`** para ele definir a senha no navegador e abrir o Dashboard (`/`).
