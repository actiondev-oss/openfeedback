# Future Spec F-0007: System 1 Low-Cost Classifier Background Worker

- **Status:** Draft (Future / Post-MLP — `docs/future-specs`)
- **Related RFCs:** [RFC-0002](../0002-identity-anonymity-and-sensitive-channels.md), [RFC-0003](../0003-sleep-agent-byollm-finops-and-routing.md), [RFC-0005](../0005-security-owasp-mcp06-and-oauth21.md)
- **Feature Flag:** Disabled by default (`CLASSIFIER_ENABLED=false`). Zero cost and zero CPU overhead when off.

---

## 1. Motivation

Traditional generative LLMs ("System 2") are overkill for per-feedback triage: they charge output tokens, add latency, and risk malformed JSON. A new class of **System 1 Decision Models** (`Clef-flash`, `Jev`, `Gemini Decisions API`, `Laya`) and quantized local encoders (`GLiClass`, `ModernBERT`, `DeBERTa-v3` via ONNX `int8`) evaluate typed questions (`yes/no`, `choice`, `score`) in a **single forward pass** with **$0 output token cost** and calibrated probabilities.

Separating **System 1 (ultra-cheap per-item classification in background)** from **System 2 (RFC-0003 Sleep Agent batch synthesis)** cuts AI costs by an order of magnitude while improving triage accuracy, safety guardrails, and escalation precision.

---

## 2. Supported Classifier Providers (Pluggable `ClassifierProvider`)

| Provider Key | Engine / Model | Deployment / License | Est. Cost | Best Fit |
| :--- | :--- | :--- | :--- | :--- |
| **`clef-flash`** | Cloudflare Workers AI `Clef-flash` (~9B, Jev-compatible API) | Managed API · Open Weights (Apache 2.0) | **~$0.038 / 1M input** ($0 output) | Default low-cost API triage; upgrade to `clef` (~27B, $0.24/1M) for screenshot vision |
| **`jev`** | TypeSafe AI `Jev` | Managed API (Closed) | **~$0.042 / 1M input** ($0 output) | Highest out-of-the-box multi-category & security accuracy |
| **`gemini-decision`** | Google `gemini-decision-1` / `gemini-decision-2` | Managed API (Google) | **$0.10 / 1M input** ($0 output) | Up to 1,000 typed questions in 1 pass + native multimodal (text, image, audio) |
| **`laya`** | Convai Innovations `Laya` (~421M encoder) | Self-hosted / Sidecar (Apache 2.0) | **$0 / token** | Strict LGPD/GDPR residency & `restricted_compliance` (zero external egress) |
| **`local-onnx`** | `GLiClass` / `ModernBERT` / `DeBERTa-v3` (`int8` quantized via `@huggingface/transformers` or `onnxruntime-node`) | Embedded Node.js `worker_threads` (CPU-only, ~90–400MB RAM) | **$0 / token** | Zero-infra single-container local mode; model weights downloaded lazily to `/data/models/` only when enabled |

---

## 3. Typed Classification Contract (Single Pass per Feedback)

When enabled, the worker sends the **already PII-scrubbed** feedback summary + sanitized route + HTTP/console error flags as `state`, requesting calibrated decisions:

1. **Product & UX Recalibration:**
   - `category`: `choice(["bug", "ux_friction", "feature_request", "support_sac", "praise"])`
   - `calibrated_severity`: `choice(["critical", "high", "medium", "low"])` *(cross-checks text against HTTP 5xx / runtime errors)*
2. **Retention & Sentiment:**
   - `sentiment`: `choice(["frustrated", "neutral", "positive"])`
   - `churn_risk`: `score(0..1)`
3. **Semantic Security & Compliance Guardrails (Layer 2 after deterministic rules):**
   - `is_prompt_injection`: `boolean` *(reinforces OWASP MCP06 firewall)*
   - `is_restricted_compliance`: `boolean` *(catches subtle harassment/fraud/ethics reports missed by keywords)*
   - `is_spam_or_noise`: `boolean`
4. **Actionable Routing:**
   - `needs_immediate_escalation`: `boolean`

---

## 4. Confidence-Gated Execution Policy

Because System 1 models return calibrated probabilities, the worker never blindly mutates records:

- **`confidence >= 0.85`:** Auto-apply classification (recalibrate severity/category, quarantine if `is_prompt_injection`, isolate into `restricted_compliance` if sensitive, trigger immediate routing rule if `needs_immediate_escalation`).
- **`0.50 <= confidence < 0.85`:** Keep deterministic values, flag `needs_review = true`, and queue for **System 2 (Sleep Agent / RFC-0003)** or human triage.
- **`confidence < 0.50`:** Discard prediction (never degrade deterministic telemetry).
- **Hard Privacy Rule (Fail-Closed):** Items already marked `sensitivity = "restricted_compliance"` are **never** sent to external cloud APIs (`clef-flash`, `jev`, `gemini-decision`); they are only processed if the configured provider is local (`laya` or `local-onnx`).

---

## 5. Background Worker & Queue Architecture (Zero-Redis All-in-One)

To preserve the single-container monolith (no mandatory Redis/BullMQ):

```text
POST /v1/feedback (or MCP submit_feedback)
  │  [Fast Path < 15ms: PII Scrubber + MCP06 + INSERT feedback_item + INSERT background_job in SAME tx]
  ▼
Table `background_jobs` (SQLite WAL or Postgres `FOR UPDATE SKIP LOCKED`)
  │
  ▼
Embedded Worker Loop
  ├── CLASSIFIER_ENABLED=false -> no jobs enqueued ($0, 0 CPU)
  ├── External API provider -> async I/O + exponential backoff + TokenBudgetGuard (FinOps)
  └── Local ONNX provider -> isolated Node.js `worker_threads` (never blocks Hono/MCP event loop)
```

### Queue Schema (`background_jobs`)
- Columns: `id`, `tenant_id`, `job_type` (`classify_feedback` | `sleep_digest` | `ttl_purge`), `payload_json`, `status` (`pending` | `running` | `done` | `dead_letter`), `attempts`, `max_attempts` (default `3`), `run_after`, `locked_at`, `last_error`, `created_at`, `updated_at`.
- **SQLite WAL mode:** `maxConcurrency = 1`, polling interval `1500ms` (respects single-writer lock cleanly).
- **Postgres mode:** `SELECT ... FOR UPDATE SKIP LOCKED` with configurable concurrency (or `pg-boss` adapter).
- **Resilience:** Stale locks (`locked_at` > 5 min) auto-reclaimed on container restart; failed jobs move to `dead_letter` after 3 exponential retries without ever losing raw feedback.

---

## 6. Promotion Checklist (When Moving from `future/` to `develop`)

- [ ] MLP v1 (All-in-One Docker + Panel + Metrics + RFC-0002) deployed and validated with initial users.
- [ ] Benchmark accuracy & latency in Portuguese (`pt-BR`) and English (`en-US`) across `clef-flash`, `gemini-decision`, and `local-onnx` (`GLiClass` / `ModernBERT`).
- [ ] Confirm `TokenBudgetGuard` records System 1 input token costs inside `llm_usage_daily` (visible in `/v1/metrics/overview` FinOps panel).
