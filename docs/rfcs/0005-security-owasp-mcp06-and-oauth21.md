# RFC-0005: Security & Privacy Architecture (PII Scrubbing, OWASP MCP06 & OAuth 2.1)

- **Status:** Implemented (`PR #1`, `PR #11`)
- **Code:** `packages/server/src/privacy/pii-scrubber.ts`, `packages/server/src/security/prompt-firewall.ts`, `packages/server/src/auth/oauth21.ts`, `SECURITY.md`

---

## 1. Threat Model

Feedback systems ingest **untrusted external text** and deliver it into **privileged AI agents** (the "lethal trifecta": private data + untrusted input + exfiltration channel — **OWASP MCP06**). OpenFeedback treats every external report as hostile by default.

## 2. Defense-in-Depth Controls

1. **Double PII Scrubbing (Client + Server):**
   - Client masks `[data-feedback-mask]` and sensitive input types (`password`, `email`, `tel`, `hidden`) before transmission.
   - Server deterministically redacts JWTs, Bearer/API tokens, emails, CPFs, CNPJs, credit cards, phone numbers, and URL query strings.
2. **OWASP MCP06 Prompt Injection Firewall (`scanPromptInjection`):**
   - Scores untrusted summaries (`0..100`) across English and Portuguese rules (instruction override, system/role spoofing, `.env`/`process.env` exfiltration, tool/shell hijack).
   - Payloads with `riskScore >= 50` are marked `quarantined: true` and matched directives are neutralized with `[BLOCKED_MCP06_INSTRUCTION]`.
   - `get_cluster_context` explicitly separates `trustedTelemetry` from `untrustedUserReports` with a mandatory `securityNotice`.
3. **Strict Anonymization for External Personal Agents:**
   - `list_friction_clusters` returns `STRICT_ANONYMIZED_AGGREGATE` (zero PII) so personal agents (e.g., Meta Muse on WhatsApp) never receive customer PII.
4. **OAuth 2.1 + PKCE (`S256`) + RFC 7591 DCR:**
   - Exposes `/.well-known/oauth-protected-resource` (RFC 9728), `/.well-known/oauth-authorization-server` (RFC 8414), `POST /oauth/register` (RFC 7591), `POST /oauth/authorize/approve`, and `POST /oauth/token` with cryptographic `SHA-256` PKCE verification.
5. **LGPD Data Minimization & Automatic TTL:**
   - Configurable retention window (`RETENTION_DAYS`, default 60 days) automatically expires raw feedback items.
   - Least-privilege tools: `draft_loop_closure` generates drafts only and never dispatches external WhatsApp/email messages autonomously.
