# RFC-0002: Identity Modes (`identified`, `pseudonymous`, `anonymous`) & Sensitive Compliance Channels

- **Status:** Accepted (Ready for Implementation — Wave 1)
- **Target Packages:** `@openfeedback/mcp-schema`, `@openfeedback/db`, `@openfeedback/server`, `@openfeedback/widget`

---

## 1. Motivation

Personal AI agents (Meta Muse on WhatsApp, Claude, ChatGPT) already know the user's name, email, and phone number. Without an explicit consent-first identity contract:
- A naive agent could **accidentally expose a reporter's identity** during a sensitive complaint (harassment, misconduct, ethics report).
- Or **strip a reporter's identity** when they want credit for a product idea or need a callback for an operational support/SAC issue.

## 2. Three Explicit Identity Postures (`identityMode`)

| Mode | Purpose | Stored Identity / Metadata | Loop Closure / Status |
| :--- | :--- | :--- | :--- |
| **`identified`** | Product idea credit, VIP feedback, operational SAC/support | `reporter` (`displayName`, `contactEmail`/`contactPhone`) with explicit opt-in | Outbound follow-up (`draft_loop_closure`) |
| **`pseudonymous`** *(Blind Relay)* | Delicate complaints where the user wants resolution updates **without** revealing identity | **Zero PII**, zero IP/User-Agent; stores only `protocolCode` + `SHA-256(claimSecret)` | Pull-only via `check_feedback_status(protocolCode, claimSecret)` |
| **`anonymous`** *(Zero-Knowledge Drop)* | Harassment, ethics/whistleblowing, high-sensitivity reports | **Zero PII**, zero IP/User-Agent, zero device/viewport/DOM telemetry | Unilateral drop (no follow-up) |

## 3. Consent-First MCP Handoff (`IDENTITY_CONSENT_REQUIRED`)

1. If an agent calls `submit_feedback` without `identityMode` (or when a sensitivity classifier detects harassment/misconduct/ethics indicators), the server pauses and returns an `AgentHandoffEnvelope` (`step: "IDENTITY_CONSENT_REQUIRED"` or `"SENSITIVE_IDENTITY_CONFIRMATION"`) instructing the agent to ask the user which mode they want **before** transmitting any identity fields.
2. **Fail-Closed Stripping:** even if a misconfigured agent sends `reporter` fields alongside `identityMode: "anonymous"` or `"pseudonymous"`, the server strips them before logging or persistence.

## 4. Isolated Sensitive Compliance Queue (`restricted_compliance`)

- Reports classified as `sensitivity: "restricted_compliance"` are **excluded by default** from `list_friction_clusters` and `get_cluster_context`.
- Accessing them requires a dedicated OAuth 2.1 scope (`compliance:read`).
- By default, `restricted_compliance` items are **never sent to third-party cloud LLMs** during Sleep Agent runs and only trigger `actionable_people` with `clearance: "compliance"` (excluding any person mentioned inside the report).
