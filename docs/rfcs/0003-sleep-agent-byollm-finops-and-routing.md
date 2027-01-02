# RFC-0003: `OpenFeedbackSleepHarness`, BYO-LLM, Daily FinOps & Natural-Language Routing Rules

- **Status:** Accepted (Planned — Wave 2)
- **Target Packages:** `@openfeedback/db`, `@openfeedback/server`

---

## 1. Motivation

Running synchronous LLM calls on every `POST /v1/feedback` creates high latency, unpredictable bills (denial-of-wallet risk), and myopic single-item analysis. OpenFeedback separates ingestion from intelligence using a **two-speed architecture**:

1. **Fast Path (Real-time, < 15ms, $0 LLM cost):** deterministic PII scrubbing, OWASP MCP06 Prompt Injection Firewall, and persistence.
2. **Deep Path (`OpenFeedbackSleepHarness` — Scheduled Batch Digestion):** wakes up on a configurable schedule (Cloudflare Cron, Vercel Cron, AWS EventBridge, or Docker cron) to cluster semantically across Web + MCP channels, synthesize root causes from forensic telemetry, evaluate routing rules, and notify actionable people.

## 2. Multi-Cloud Harness Architecture (Vercel AI SDK + Checkpointed State Machine)

To remain 100% portable across Cloudflare Workers, Vercel, AWS Lambda, and Docker without platform lock-in, the harness combines:
- **Vercel AI SDK (`ai`)** as the universal BYO-LLM model layer (`@ai-sdk/openai`, `@ai-sdk/google`, `@ai-sdk/anthropic`, and `@ai-sdk/openai-compatible` for **OpenRouter**, Groq, DeepSeek, and local **Ollama**).
- **`OpenFeedbackSleepHarness`** (~250-line auditable state machine) persisting checkpoints in `sleep_agent_runs`:
  `load_pending_batch` → `digest_and_cluster` → `evaluate_routing_rules` → `dispatch_or_handoff`.

## 3. BYO-LLM Security & Daily FinOps (`TokenBudgetGuard`)

- Tenant API keys are encrypted at rest with Web Crypto **AES-256-GCM**, never returned in plaintext (`keyHint` only), and never exposed to MCP tools.
- Every tenant configures `daily_token_limit` and `daily_cost_cap_usd`.
- Before each LLM step, `TokenBudgetGuard` checks `llm_usage_daily` (**fail-closed circuit breaker**): if exhausted, digestion pauses cleanly with zero data loss and zero surprise bills.

## 4. Actionable People & Compiled Natural-Language Routing Rules

- Tenants register `actionable_people` (`name`, `role`, `clearance`, `channels`, `quiet_hours`, `allow_critical_override`).
- Operators write or dictate routing rules in natural language (e.g., *"Alert Lucas immediately on WhatsApp for checkout HTTP 500s; send UX ideas in the 9am email digest to Ana"*).
- Rules are compiled once into an auditable JSON AST (`compiled_rule_json`) with deterministic `cooldown_minutes` and `quiet_hours` enforcement, logged in `notification_dispatch_log`.
