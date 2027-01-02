# Changelog

## [0.1.1](https://github.com/actiondev-oss/openfeedback/compare/v0.1.0...v0.1.1) (2027-01-02)


### Features

* initial OpenFeedback monorepo with bidirectional MCP, PII scrubber, Shadow DOM widget, and multi-cloud adapters ([0cf4e99](https://github.com/actiondev-oss/openfeedback/commit/0cf4e99d686dbccbf83370a0f681698ef89fd63f))
* **onboarding:** multi-tenant DB schema + agent-native auto-setup (/mcp/onboarding) with AgentHandoffEnvelope ([#8](https://github.com/actiondev-oss/openfeedback/issues/8)) ([ee47041](https://github.com/actiondev-oss/openfeedback/commit/ee47041580c235a7dd7fa2346972529fe68aae31))
* **server:** persistent Cloudflare D1 Drizzle storage adapter ([#10](https://github.com/actiondev-oss/openfeedback/issues/10)) ([f722bfc](https://github.com/actiondev-oss/openfeedback/commit/f722bfc63480e3091b01ac325b01ddb68b60f67e))
* **web:** add AD 2027 landing page, live MCP sandbox, docs, thesis, and FAQ ([#1](https://github.com/actiondev-oss/openfeedback/issues/1)) ([8819bfa](https://github.com/actiondev-oss/openfeedback/commit/8819bfaf7fa89b74b4ebec4bbe041da02b526e59))
* **web:** add floating interactive feedback widget with screenshot highlight/blackout editor ([#3](https://github.com/actiondev-oss/openfeedback/issues/3)) ([b4cce46](https://github.com/actiondev-oss/openfeedback/commit/b4cce46524c2edaef22459dbf731c518e90bc216))
* **web:** right-side full-height feedback drawer (Mesh/Google UX + AD 2027 design) ([#4](https://github.com/actiondev-oss/openfeedback/issues/4)) ([0604b9c](https://github.com/actiondev-oss/openfeedback/commit/0604b9c40a145a6981537365a545f9d4446f34c3))
* **web:** Web Speech API dictation, keyboard shortcuts (Enter/ESC), and responsive mobile drawer ([#5](https://github.com/actiondev-oss/openfeedback/issues/5)) ([f049e06](https://github.com/actiondev-oss/openfeedback/commit/f049e0679b44a4220b4f5149dd9e1c4a0724a8bd))
* **widget:** ForensicRingBuffer (network traces, breadcrumbs, computedStyles) + MCP get_cluster_context ([#9](https://github.com/actiondev-oss/openfeedback/issues/9)) ([1ff81fc](https://github.com/actiondev-oss/openfeedback/commit/1ff81fc6b254e470860bdbb7d3981bfc2bd2b0f9))


### Bug Fixes

* **web:** responsive layout across all devices + edge-to-edge mobile feedback drawer ([#6](https://github.com/actiondev-oss/openfeedback/issues/6)) ([919cf6f](https://github.com/actiondev-oss/openfeedback/commit/919cf6f0272391d7d697a84ae934f50f5e8eb0f1))


### Security & Privacy (OWASP MCP06 / LGPD)

* **ci:** PR prompt-injection firewall, Google OSV-Scanner audit routine, and dependency CVE patches ([#15](https://github.com/actiondev-oss/openfeedback/issues/15)) ([008e5c3](https://github.com/actiondev-oss/openfeedback/commit/008e5c3e28408f76bad35c52ab95902c835f5715))
* **server:** OWASP MCP06 Prompt Injection Firewall + OAuth 2.1 PKCE (S256) & RFC 7591 DCR ([#11](https://github.com/actiondev-oss/openfeedback/issues/11)) ([8b84397](https://github.com/actiondev-oss/openfeedback/commit/8b84397be63d9d42780abcf2cad239abd9f976d7))


### Documentation

* add bilingual Open-Source Architecture & Self-Host Topology ([#12](https://github.com/actiondev-oss/openfeedback/issues/12)) ([f0f6ab2](https://github.com/actiondev-oss/openfeedback/commit/f0f6ab2a191c417aca98c065360dc953b91183b7))
* move release engineering to RELEASING.md and keep docs/rfcs strictly product RFCs ([#16](https://github.com/actiondev-oss/openfeedback/issues/16)) ([200d8d2](https://github.com/actiondev-oss/openfeedback/commit/200d8d20fbf9754631d6bb939155e932d0dfa1d5))
* **rfcs:** add public technical RFCs (0001–0003) separating specs from code ([#13](https://github.com/actiondev-oss/openfeedback/issues/13)) ([334c0a8](https://github.com/actiondev-oss/openfeedback/commit/334c0a82b8d94588c96a1cc1ccb964cd1d75b97f))
* **rfcs:** complete end-to-end product RFC map (RFC-0001 through RFC-0006) ([#14](https://github.com/actiondev-oss/openfeedback/issues/14)) ([191f9aa](https://github.com/actiondev-oss/openfeedback/commit/191f9aad9b2495d1c8e78bcb587c0460cd1f07eb))
