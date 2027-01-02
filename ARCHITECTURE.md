# OpenFeedback Software Architecture

OpenFeedback is structured as a **Modular Monolith** combining **Vertical Slices**, **Lightweight DDD**, **Event-Driven Design (EDD)** on the backend, and **Atomic Design + Feature Modules** on the frontend — keeping the codebase small, reusable, and easy to evolve without over-engineering.

---

## 1. Backend Architecture (`packages/server/src/`)

```mermaid
flowchart TB
    ROOT["app.ts (Composition Root)"]

    subgraph SLICES["Vertical Slices (1 folder = 1 business capability)"]
      S1["slices/ingestion"]
      S2["slices/triage-clusters"]
      S3["slices/metrics (CQRS Read-Model)"]
      S4["slices/projects"]
      S5["slices/onboarding"]
      S6["slices/auth-oauth"]
      S7["slices/discovery"]
    end

    subgraph DOMAIN["Lightweight DDD + EDD (Pure, Zero HTTP/SQL)"]
      BUS["domain/events/DomainEventBus"]
      PRI["privacy/ (PII Scrubber)"]
      SEC["security/ (OWASP MCP06 + Sensitivity)"]
    end

    subgraph INFRA["Ports & Adapters"]
      STO["storage/ (SQLite WAL | D1 | Memory)"]
      EML["email/ (Console | Resend | SMTP)"]
      MCP["mcp/ (Stateless Streamable HTTP)"]
    end

    ROOT --> SLICES
    S1 --> BUS
    S2 --> BUS
    S5 --> BUS
    S6 --> BUS
    SLICES --> DOMAIN
    SLICES --> INFRA
    INFRA --> DOMAIN
```

### Dependency Boundary Rules

| Layer | May Import From | Must **NOT** Import From |
| :--- | :--- | :--- |
| **`domain/`** | `@openfeedback/mcp-schema` | `slices/`, `storage/`, `adapters/`, Hono |
| **`slices/<x>/`** | `domain/`, `slices/shared/`, `storage/types`, `auth/`, `discovery/`, `onboarding/`, `mcp/` | **Any other `slices/<y>/`** |
| **`storage/` & `email/`** | `domain/`, `@openfeedback/db`, `@openfeedback/mcp-schema` | `slices/` |
| **`app.ts`** | Everything (Composition Root) | — |

### Event-Driven Design (EDD)

Slices never call each other directly. State transitions emit typed events on `DomainEventBus`:

- **`FeedbackIngested`** — emitted by `slices/ingestion` after PII scrubbing, OWASP MCP06 scanning, and persistence.
- **`ComplianceReportDetected`** — emitted when a report enters the isolated `restricted_compliance` queue (RFC-0002).
- **`ClusterResolved`** — emitted by `slices/triage-clusters` when a cluster transitions to `resolved`.
- **`TenantProvisioned`** — emitted by `slices/auth-oauth` or `slices/onboarding` when a workspace + default project are created.
- **`ProjectCreated`** — emitted by `slices/projects` when a new project is added.

Future background workers (e.g., System 1 Classifier Worker and RFC-0003 Sleep Agent) subscribe to these events without modifying any existing slice.

---

## 2. Frontend Architecture (`packages/app` & `openfeedback-web`)

Frontend packages follow **Atomic Design (Pure UI)** + **Feature Modules (Orchestration)**:

```text
src/
├── ui/                 # Atomic Design — 100% pure, reusable, typed & documented
│   ├── tokens/         # Design tokens (colors, typography, spacing, radii)
│   ├── atoms/          # Button, Badge, Input, Icon, Kbd, StatusDot, CodeInline
│   ├── molecules/      # MetricCard, CopyPageButton, SearchInput, FilterChip, IdentityBadge
│   ├── organisms/      # ClustersTable, ForensicInspector, SidebarNav, TimeseriesChart
│   └── templates/      # DashboardShell, DocsThreeColLayout, AuthCenteredLayout
├── features/           # Vertical slices on the frontend (state, API calls, composing ui/)
└── lib/                # Typed API client sharing contracts from @openfeedback/mcp-schema
```

- **`ui/` components never fetch data** and expose documented `Props` interfaces.
- **`features/` modules own API calls and state** and compose `ui/` primitives.
