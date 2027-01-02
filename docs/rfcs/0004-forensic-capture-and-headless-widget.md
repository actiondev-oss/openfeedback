# RFC-0004: Forensic Context Capture & Headless Widget Architecture

- **Status:** Partially Implemented (`ForensicRingBuffer` in `PR #9`; `./headless` export & R2 media planned in Wave 1/3)
- **Code:** `packages/widget/src/forensics.ts`, `packages/widget/src/index.ts`, `packages/mcp-schema/src/index.ts`

---

## 1. Motivation

Plain-text bug reports force developers and coding agents to guess how a failure happened. To let any AI coding agent (Antigravity, Claude Code, Codex, Cursor, Windsurf, Copilot, Gemini CLI) reproduce and fix issues on the first try, the capture layer must attach **structured, privacy-safe forensic context** automatically.

## 2. Client-Side Capture Layers

1. **`ForensicRingBuffer` (Zero-Deps Circular Buffer):**
   - **Network Traces (last 15):** wraps `window.fetch` recording `method`, sanitized `urlPath` (query strings and request/response bodies stripped), HTTP `status`, `durationMs`, and `failed` flag (ignoring OpenFeedback's own endpoint).
   - **Runtime Errors (last 10):** captures `window.onerror` and `unhandledrejection` with sanitized source paths.
   - **Interaction Breadcrumbs (last 20):** records click target selectors and route changes (`popstate`/`hashchange`), **never** capturing input values or elements inside `[data-feedback-mask]`.
2. **Resilient DOM Anchor:**
   - Captures `cssSelector`, `xpath`, sanitized `textExcerpt`, `viewport`, `boundingBox`, and key `computedStyles` (`display`, `position`, `visibility`, `opacity`, `zIndex`, `overflow`).
3. **Visual Capture & Local Redaction:**
   - Tab capture (`getDisplayMedia` with `preferCurrentTab`), clipboard paste (`Ctrl+V`), drag-and-drop upload, plus client-side Canvas **Highlight** and **Blackout (PII Redact)** before any image leaves the browser.
4. **Progressive Voice Dictation & Keyboard Ergonomics:**
   - Feature-detects native Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) and exposes a microphone trigger only when supported.
   - `Enter` submits when focused on the description field (`Shift+Enter` inserts newline); `ESC` hides the drawer while preserving the draft.

## 3. Dual Packaging Mode (`Plug-and-Play` vs. `Headless`)

- **`@openfeedback/widget` (default):** drop-in Shadow DOM `<open-feedback>` Web Component for any site or framework.
- **`@openfeedback/widget/headless`:** pure TypeScript primitives (`ForensicRingBuffer`, DOM/XPath anchor helpers, masking utilities) so existing apps can keep their own UI while reusing the forensic engine.
