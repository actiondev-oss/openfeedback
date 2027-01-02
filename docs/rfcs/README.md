# OpenFeedback RFCs & Technical Specifications (`docs/rfcs/`)

Following standard open-source engineering practice (Rust, MCP, Kubernetes, React), **specifications live separately from executable code**:

- **`docs/rfcs/`** — The *why*, threat model, contracts, and architectural decisions (**RFCs**). Each RFC carries an explicit lifecycle status (`Draft` → `Accepted` → `Implemented` → `Superseded`) and links directly to the code that implements it.
- **`packages/*`** — The *how* (executable source code, Zod schemas, migrations, and automated tests).

---

## RFC Index

| RFC | Title | Status | Code Reference |
| :---: | :--- | :---: | :--- |
| **[RFC-0001](./0001-agent-native-onboarding-handoff.md)** | Multi-Tenant Auto-Setup (`/mcp/onboarding`) & `AgentHandoffEnvelope` | **Implemented** | `packages/mcp-schema/src/onboarding.ts`, `packages/server/src/onboarding/service.ts`, `packages/db/src/schema.ts` |
| **[RFC-0002](./0002-identity-anonymity-and-sensitive-channels.md)** | Identity Modes (`identified`, `pseudonymous`, `anonymous`) & Sensitive Compliance Channels | **Accepted** | *Next in Wave 1* |
| **[RFC-0003](./0003-sleep-agent-byollm-finops-and-routing.md)** | `OpenFeedbackSleepHarness`, BYO-LLM, Daily FinOps Budget & Natural-Language Routing Rules | **Accepted** | *Planned in Wave 2* |
