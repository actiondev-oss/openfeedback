# Changelog

## [0.1.1](https://github.com/actiondev-oss/openfeedback/compare/v0.1.0...v0.1.1) (2027-01-02)


### Features

* initial OpenFeedback monorepo with bidirectional MCP, PII scrubber, Shadow DOM widget, and multi-cloud adapters ([0cf4e99](https://github.com/actiondev-oss/openfeedback/commit/0cf4e99d686dbccbf83370a0f681698ef89fd63f))
* **onboarding:** multi-tenant DB schema + agent-native auto-setup (/mcp/onboarding) with AgentHandoffEnvelope ([#8](https://github.com/actiondev-oss/openfeedback/issues/8)) ([ee47041](https://github.com/actiondev-oss/openfeedback/commit/ee47041580c235a7dd7fa2346972529fe68aae31))
* **web:** add AD 2027 landing page, live MCP sandbox, docs, thesis, and FAQ ([#1](https://github.com/actiondev-oss/openfeedback/issues/1)) ([8819bfa](https://github.com/actiondev-oss/openfeedback/commit/8819bfaf7fa89b74b4ebec4bbe041da02b526e59))
* **widget:** ForensicRingBuffer (network traces, breadcrumbs, computedStyles) + MCP get_cluster_context ([#9](https://github.com/actiondev-oss/openfeedback/issues/9)) ([1ff81fc](https://github.com/actiondev-oss/openfeedback/commit/1ff81fc6b254e470860bdbb7d3981bfc2bd2b0f9))


### Security & Privacy (OWASP MCP06 / LGPD)

* **ci:** PR prompt-injection firewall, Google OSV-Scanner audit routine, and dependency CVE patches ([#15](https://github.com/actiondev-oss/openfeedback/issues/15)) ([008e5c3](https://github.com/actiondev-oss/openfeedback/commit/008e5c3e28408f76bad35c52ab95902c835f5715))
* **server:** OWASP MCP06 Prompt Injection Firewall + OAuth 2.1 PKCE (S256) & RFC 7591 DCR ([#11](https://github.com/actiondev-oss/openfeedback/issues/11)) ([8b84397](https://github.com/actiondev-oss/openfeedback/commit/8b84397be63d9d42780abcf2cad239abd9f976d7))
