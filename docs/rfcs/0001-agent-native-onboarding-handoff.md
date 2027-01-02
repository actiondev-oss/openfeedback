# RFC-0001: Multi-Tenant Agent-Native Onboarding & `AgentHandoffEnvelope`

- **Status:** Implemented (`PR #8`, `PR #10`, `PR #11`)
- **Code:** `packages/mcp-schema/src/onboarding.ts`, `packages/server/src/onboarding/service.ts`, `packages/server/src/auth/oauth21.ts`, `packages/db/src/schema.ts`

---

## 1. Motivation

Traditional SaaS onboarding forces developers and operators to leave their AI agent, create an account on a web dashboard, copy API keys, and manually wire SDKs. In an agent-first ecosystem, users should be able to bootstrap a multi-tenant OpenFeedback project **from inside any MCP-compatible agent** (or symmetrically via a web portal) in under 60 seconds — without leaking admin secrets into LLM chat history.

## 2. The `AgentHandoffEnvelope` Pattern (MCP Ergonomics)

Whenever an MCP tool requires an out-of-band human action (email verification, OAuth 2.1 consent, or outbound message approval), the server returns a standardized envelope instead of a raw error:

```json
{
  "state": "NEEDS_HUMAN_ACTION",
  "step": "EMAIL_VERIFICATION",
  "humanAction": {
    "title": "Verify your email",
    "why": "We verify email ownership before provisioning the tenant and issuing widget credentials.",
    "canAlsoCompleteInChat": true,
    "actionUrl": "https://app.example.com/onboarding?challenge=chg_123",
    "instructions": [
      "Open the verification email",
      "Click the Magic Link OR reply with the 6-digit code in this chat"
    ]
  },
  "agentNextStep": {
    "tellHuman": "Inform the user a 6-digit code and Magic Link were sent (valid 10 min).",
    "resumeWithTool": "verify_onboarding",
    "requiredArgs": ["challengeId", "code"]
  }
}
```

## 3. Bootstrap vs. Operational MCP Surface

To prevent context-window bloat, OpenFeedback exposes two separate MCP endpoints:
1. **`POST /mcp/onboarding` (Unauthenticated Bootstrap, Rate-Limited):** `start_onboarding`, `verify_onboarding`, `check_setup_health`.
2. **`POST /mcp` (Tenant-Scoped Operational MCP, OAuth 2.1 PKCE `S256` + RFC 7591 DCR):** `submit_feedback`, `list_friction_clusters`, `get_cluster_context`, `draft_loop_closure`, `update_cluster_status`.

## 4. Security Guarantees

- **Anti-spam:** max 3 OTP emails/hour per email, 10-minute TTL, max 3 verification attempts, `SHA-256` hashed codes/tokens.
- **Zero admin secrets in chat:** only the origin-scoped `publicWidgetKey` (`of_pub_...`) is returned to coding agents for automatic `<open-feedback>` installation; operational read/write MCP access requires out-of-band **OAuth 2.1 PKCE (`S256`)** consent.
