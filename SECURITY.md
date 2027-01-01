# Security Policy

## Scope & Threat Model (OWASP MCP06)

OpenFeedback ingests **untrusted user input** (via Web Widget and `submit_feedback` MCP tool) and serves structured context to AI agents. Our security architecture enforces:

1. **Client + Server PII Scrubbing:** Sensitive fields (`password`, emails, CPFs, cards, `data-feedback-mask`) are masked locally before leaving the browser and re-scrubbed deterministically on the server.
2. **Strict Data Separation (OWASP MCP06):** Telemetry metadata is isolated from untrusted free-text user feedback, and all MCP responses explicitly tag untrusted content.
3. **Anonymized Business Mode:** `list_friction_clusters` never exposes raw PII or personal identifiers to external personal agents (such as Meta Muse on WhatsApp).
4. **Least Privilege & Human-in-the-Loop:** `draft_loop_closure` generates drafts only; no MCP tool autonomously sends WhatsApp/email messages or mutates production code without explicit out-of-band human approval.

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.
Email **contato@actiondev.com.br** with `[SECURITY] OpenFeedback` in the subject line. We aim to acknowledge reports within 48 hours.
