# Changelog

All notable changes to **OpenFeedback** are documented in this file automatically by **Google Release Please** (Conventional Commits).

## [0.1.0](https://github.com/actiondev-oss/openfeedback/releases/tag/v0.1.0) (2027-01-02)

### Features

* **app:** AD 2027 Impeccable UI upgrade for embedded web panel (`#23`)
* **onboarding:** `GET /setup.md` agent playbook and one-time `/activate` panel flow (`#22`)
* **discovery:** MCP Server Card (`/.well-known/mcp/server-card.json`), `/llms.txt`, `/f/:slug`, Public Intake MCP (`/mcp/public`) & Auto-IndexNow (`#21`)
* **app:** embedded web panel (`@openfeedback/app`) and first-boot human auth (`/setup`, `/login`, HttpOnly sessions) (`#19`)
* **identity:** RFC-0002 identity modes (`identified`, `pseudonymous`, `anonymous`), blind status protocol (`check_feedback_status`), and `restricted_compliance` isolation (`#18`)
* **server:** persistent SQLite WAL adapter (`NodeSqliteStorageAdapter`), dashboard metrics API, and same-origin `/widget.js` (`#17`)
* **widget:** `ForensicRingBuffer` (sanitized fetch traces, runtime errors, interaction breadcrumbs, DOM anchor) and Shadow DOM `<open-feedback>` Web Component

### Security & Privacy (OWASP MCP06 / LGPD)

* **security:** double PII scrubbing (client + server), OWASP MCP06 prompt-injection firewall with quarantine scoring, OAuth 2.1 PKCE (`S256`) + RFC 7591 DCR, and PR prompt-injection CI guard (`#15`)
