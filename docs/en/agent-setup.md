# OpenFeedback — Agent-Native Setup Playbook (`AGENT_SETUP`)

> Read this guide when a human asks you (any AI coding or personal agent: Antigravity, Claude Code, Codex, Cursor, Windsurf, GitHub Copilot, Gemini CLI, ChatGPT, Meta Muse) to set up **OpenFeedback** in their project.

---

## Core Rules (Read Before Executing)

1. **Never fabricate credentials or passwords.** Account creation requires a 10-second human email confirmation (6-digit OTP or Magic Link).
2. **Never ask the human for a password in chat.** After onboarding verifies their email, give them the one-time `panelActivationUrl` so they set their password directly in the browser.
3. **Respect `AgentHandoffEnvelope`.** Whenever `/mcp/onboarding` returns `handoff.state === "NEEDS_HUMAN_ACTION"`, relay `handoff.agentNextStep.tellHuman` verbatim to the human and wait for their reply.

---

## Step-by-Step Autonomous Setup (Against Any Running Instance)

Assume `BASE_URL` is the running OpenFeedback origin (e.g. `http://localhost:8787` or `https://feedback.yourcompany.com`).

### Step 1 — Inspect the Local Project
Inspect `package.json`, framework config, or HTML entrypoints to infer:
- `orgName` (organization/company name)
- `projectName` (app or website name)
- `siteOrigin` (production or local URL, e.g. `https://myapp.com` or `http://localhost:3000`)

Ask the human **only** for what is missing — typically their **email address** to verify ownership.

### Step 2 — Start Onboarding via Bootstrap MCP (`POST ${BASE_URL}/mcp/onboarding`)
Call JSON-RPC `tools/call` → `start_onboarding` (no auth token required):

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "start_onboarding",
    "arguments": {
      "email": "founder@company.com",
      "orgName": "Acme Corp",
      "projectName": "Acme Web App",
      "siteOrigin": "https://acme.com",
      "locale": "en-US"
    }
  }
}
```

The server sends a 6-digit OTP + Magic Link to the human's email (or prints it to the server console in local dev) and returns `challengeId` + `AgentHandoffEnvelope` (`EMAIL_VERIFICATION`).

### Step 3 — Ask Human for the 6-Digit Code & Verify
Relay `handoff.agentNextStep.tellHuman` to the human. Once they reply with the 6-digit code, call `verify_onboarding`:

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "verify_onboarding",
    "arguments": {
      "challengeId": "<challengeId from step 2>",
      "code": "123456"
    }
  }
}
```

The response returns:
- `tenantId`, `projectId`, `publicWidgetKey`
- `widgetSnippet` (ready to paste into the app)
- `panelActivationUrl` (one-time browser link for the human to set their Web Panel password)
- `handoff` (`OAUTH_CONSENT` URL for connecting operational MCP tools)

### Step 4 — Install the Widget & Configure MCP
1. Embed `widgetSnippet` in the project's root layout (`<script type="module" src="${BASE_URL}/widget.js">` + `<open-feedback endpoint="${BASE_URL}/v1/feedback" project-key="<publicWidgetKey>"></open-feedback>`), or install `@openfeedback/widget` (`pnpm add @openfeedback/widget`).
2. Add the OpenFeedback MCP server to the user's MCP client configuration (`url: "${BASE_URL}/mcp"`, `transport: "streamable-http"`).

### Step 5 — Smoke-Test via MCP (`submit_feedback`) & Verify (`check_setup_health`)
**Always use MCP — not REST `/v1/feedback` — when an agent submits feedback.** Send one test feedback event via MCP `tools/call` → `submit_feedback` on `POST ${BASE_URL}/mcp` (with header `X-OpenFeedback-Key: <publicWidgetKey>` or your registered native MCP tool), then call `check_setup_health(projectId)` until `healthy === true` (`handoff.state === "VERIFIED"`).

Finally, present to the human:
- Confirmation that the widget and first test event are verified;
- The **`panelActivationUrl`** so they can set their password and open the Dashboard (`/`).
