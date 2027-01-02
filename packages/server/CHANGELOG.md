# Changelog

## [0.1.1](https://github.com/actiondev-oss/openfeedback/compare/v0.1.0...v0.1.1) (2027-01-02)


### Features

* initial OpenFeedback monorepo with bidirectional MCP, PII scrubber, Shadow DOM widget, and multi-cloud adapters ([0cf4e99](https://github.com/actiondev-oss/openfeedback/commit/0cf4e99d686dbccbf83370a0f681698ef89fd63f))
* **onboarding:** multi-tenant DB schema + agent-native auto-setup (/mcp/onboarding) with AgentHandoffEnvelope ([#8](https://github.com/actiondev-oss/openfeedback/issues/8)) ([ee47041](https://github.com/actiondev-oss/openfeedback/commit/ee47041580c235a7dd7fa2346972529fe68aae31))
* **server:** persistent Cloudflare D1 Drizzle storage adapter ([#10](https://github.com/actiondev-oss/openfeedback/issues/10)) ([f722bfc](https://github.com/actiondev-oss/openfeedback/commit/f722bfc63480e3091b01ac325b01ddb68b60f67e))
* **web:** add floating interactive feedback widget with screenshot highlight/blackout editor ([#3](https://github.com/actiondev-oss/openfeedback/issues/3)) ([b4cce46](https://github.com/actiondev-oss/openfeedback/commit/b4cce46524c2edaef22459dbf731c518e90bc216))
* **widget:** ForensicRingBuffer (network traces, breadcrumbs, computedStyles) + MCP get_cluster_context ([#9](https://github.com/actiondev-oss/openfeedback/issues/9)) ([1ff81fc](https://github.com/actiondev-oss/openfeedback/commit/1ff81fc6b254e470860bdbb7d3981bfc2bd2b0f9))


### Security & Privacy (OWASP MCP06 / LGPD)

* **ci:** PR prompt-injection firewall, Google OSV-Scanner audit routine, and dependency CVE patches ([#15](https://github.com/actiondev-oss/openfeedback/issues/15)) ([008e5c3](https://github.com/actiondev-oss/openfeedback/commit/008e5c3e28408f76bad35c52ab95902c835f5715))
* **server:** OWASP MCP06 Prompt Injection Firewall + OAuth 2.1 PKCE (S256) & RFC 7591 DCR ([#11](https://github.com/actiondev-oss/openfeedback/issues/11)) ([8b84397](https://github.com/actiondev-oss/openfeedback/commit/8b84397be63d9d42780abcf2cad239abd9f976d7))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @openfeedback/db bumped to 0.1.1
    * @openfeedback/mcp-schema bumped to 0.1.1
