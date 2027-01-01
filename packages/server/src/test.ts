import assert from "node:assert/strict";
import test from "node:test";
import { createOpenFeedbackApp } from "./app.js";
import { ConsoleEmailAdapter } from "./email/adapter.js";
import { scrubPii } from "./privacy/pii-scrubber.js";

test("PII scrubber redacts email, CPF, phone, and JWT", () => {
  const raw =
    "Erro no checkout do joao@teste.com CPF 123.456.789-01 tel (19) 99999-8888 token Bearer abcdefghijklmnopqrstuvwx";
  const res = scrubPii(raw);
  assert.equal(res.text.includes("joao@teste.com"), false);
  assert.equal(res.text.includes("123.456.789-01"), false);
  assert.equal(res.text.includes("99999-8888"), false);
  assert.equal(res.text.includes("abcdefghijklmnopqrstuvwx"), false);
  assert.ok(res.redactedCount >= 4);
});

test("End-to-end bidirectional MCP flow (submit -> list -> context -> draft with handoff -> resolve)", async () => {
  const app = createOpenFeedbackApp({ publicBaseUrl: "https://feedback.actiondev.com.br" });

  // 1. Submit via Widget REST
  const widgetRes = await app.request("/v1/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: "Botão de finalizar pedido trava no Safari. Meu email: ana@loja.com",
      category: "bug",
      severity: "high",
      routeOrFeature: "/checkout",
      domAnchor: { cssSelector: "#btn-checkout", urlPath: "/checkout?token=secret123" },
      optInFollowup: true,
      followupChannel: "whatsapp",
    }),
  });
  assert.equal(widgetRes.status, 201);
  const widgetData = (await widgetRes.json()) as { clusterId: string; piiRedactedCount: number };
  assert.ok(widgetData.clusterId);
  assert.equal(widgetData.piiRedactedCount, 1);

  // 2. Submit second report via MCP (Meta Muse / WhatsApp) on same route -> clusters together!
  const mcpSubmit = await app.request("/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "submit_feedback",
        arguments: {
          summary: "Cliente reportou no WhatsApp que o checkout não conclui",
          category: "bug",
          severity: "critical",
          channel: "whatsapp_muse",
          routeOrFeature: "/checkout",
          domAnchor: { cssSelector: "#btn-checkout" },
          optInFollowup: true,
          followupChannel: "whatsapp",
        },
      },
    }),
  });
  assert.equal(mcpSubmit.status, 200);
  const mcpSubmitJson = (await mcpSubmit.json()) as {
    result: { structuredContent: { clusterId: string; reportCount: number } };
  };
  assert.equal(mcpSubmitJson.result.structuredContent.clusterId, widgetData.clusterId);
  assert.equal(mcpSubmitJson.result.structuredContent.reportCount, 2);

  // 3. List anonymized clusters (Meta Muse safe mode)
  const listRes = await app.request("/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "list_friction_clusters", arguments: { limit: 5 } },
    }),
  });
  const listJson = (await listRes.json()) as {
    result: { structuredContent: { privacyMode: string; clusters: Array<{ id: string; severity: string }> } };
  };
  assert.equal(listJson.result.structuredContent.privacyMode, "STRICT_ANONYMIZED_AGGREGATE");
  assert.equal(listJson.result.structuredContent.clusters[0].severity, "critical");

  // 4. Draft loop closure -> includes explicit AgentHandoffEnvelope!
  const draftRes = await app.request("/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "draft_loop_closure",
        arguments: {
          clusterId: widgetData.clusterId,
          resolutionSummary: "Corrigimos o travamento do botão de finalizar pedido no Safari mobile",
          targetChannel: "whatsapp",
          locale: "pt-BR",
        },
      },
    }),
  });
  const draftJson = (await draftRes.json()) as {
    result: {
      structuredContent: {
        autonomouslySent: boolean;
        eligibleOptInUsers: number;
        handoff: { state: string; step: string };
      };
    };
  };
  assert.equal(draftJson.result.structuredContent.autonomouslySent, false);
  assert.equal(draftJson.result.structuredContent.eligibleOptInUsers, 2);
  assert.equal(draftJson.result.structuredContent.handoff.state, "NEEDS_HUMAN_ACTION");
  assert.equal(draftJson.result.structuredContent.handoff.step, "WHATSAPP_APPROVAL_REQUIRED");
});

test("Agent-native multi-tenant auto-setup via /mcp/onboarding with AgentHandoffEnvelope", async () => {
  const emailAdapter = new ConsoleEmailAdapter();
  const app = createOpenFeedbackApp({
    email: emailAdapter,
    publicBaseUrl: "https://feedback.actiondev.com.br",
    webAppBaseUrl: "https://openfeedback.pages.dev",
  });

  // 1. Agent calls start_onboarding -> receives NEEDS_HUMAN_ACTION (EMAIL_VERIFICATION)
  const startRes = await app.request("/mcp/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: {
        name: "start_onboarding",
        arguments: {
          email: "founder@minhaloja.com.br",
          orgName: "Minha Loja",
          projectName: "Checkout Web",
          siteOrigin: "https://minhaloja.com.br",
          locale: "pt-BR",
        },
      },
    }),
  });
  assert.equal(startRes.status, 200);
  const startJson = (await startRes.json()) as {
    result: {
      structuredContent: {
        challengeId: string;
        handoff: { state: string; step: string; humanAction?: { canAlsoCompleteInChat: boolean } };
      };
    };
  };
  const { challengeId, handoff: startHandoff } = startJson.result.structuredContent;
  assert.ok(challengeId);
  assert.equal(startHandoff.state, "NEEDS_HUMAN_ACTION");
  assert.equal(startHandoff.step, "EMAIL_VERIFICATION");
  assert.equal(startHandoff.humanAction?.canAlsoCompleteInChat, true);
  assert.equal(emailAdapter.sent.length, 1);

  const otpCode = emailAdapter.sent[0].code;
  assert.match(otpCode, /^\d{6}$/);

  // 2. Wrong OTP fails gracefully with remaining attempts handoff
  const badVerify = await app.request("/mcp/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: { name: "verify_onboarding", arguments: { challengeId, code: "000000" } },
    }),
  });
  const badJson = (await badVerify.json()) as {
    result: { structuredContent: { verified: boolean; handoff: { state: string } } };
  };
  if (otpCode !== "000000") {
    assert.equal(badJson.result.structuredContent.verified, false);
    assert.equal(badJson.result.structuredContent.handoff.state, "NEEDS_HUMAN_ACTION");
  }

  // 3. Correct OTP provisions tenant + project + widgetSnippet + OAUTH_CONSENT handoff
  const verifyRes = await app.request("/mcp/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: { name: "verify_onboarding", arguments: { challengeId, code: otpCode } },
    }),
  });
  const verifyJson = (await verifyRes.json()) as {
    result: {
      structuredContent: {
        verified: boolean;
        tenantId: string;
        projectId: string;
        publicWidgetKey: string;
        widgetSnippet: string;
        handoff: { state: string; step: string; humanAction?: { actionUrl?: string } };
      };
    };
  };
  const provisioned = verifyJson.result.structuredContent;
  assert.equal(provisioned.verified, true);
  assert.ok(provisioned.tenantId.startsWith("ten_"));
  assert.ok(provisioned.projectId.startsWith("prj_"));
  assert.ok(provisioned.publicWidgetKey.startsWith("of_pub_"));
  assert.ok(provisioned.widgetSnippet.includes(provisioned.publicWidgetKey));
  assert.equal(provisioned.handoff.step, "OAUTH_CONSENT");
  assert.ok(provisioned.handoff.humanAction?.actionUrl?.includes("https://openfeedback.pages.dev/oauth/authorize"));

  // 4. check_setup_health before first event -> FIRST_EVENT_PENDING
  const healthBefore = await app.request("/mcp/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 13,
      method: "tools/call",
      params: { name: "check_setup_health", arguments: { projectId: provisioned.projectId } },
    }),
  });
  const healthBeforeJson = (await healthBefore.json()) as {
    result: { structuredContent: { healthy: boolean; handoff: { step: string } } };
  };
  assert.equal(healthBeforeJson.result.structuredContent.healthy, false);
  assert.equal(healthBeforeJson.result.structuredContent.handoff.step, "FIRST_EVENT_PENDING");

  // 5. Widget sends first event scoped via X-OpenFeedback-Key -> check_setup_health becomes VERIFIED!
  const firstEvent = await app.request("/v1/feedback", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-OpenFeedback-Key": provisioned.publicWidgetKey,
    },
    body: JSON.stringify({
      summary: "Primeiro feedback de teste do auto-setup!",
      category: "praise",
      severity: "low",
    }),
  });
  assert.equal(firstEvent.status, 201);
  const firstEventData = (await firstEvent.json()) as { tenantId: string; projectId: string };
  assert.equal(firstEventData.tenantId, provisioned.tenantId);
  assert.equal(firstEventData.projectId, provisioned.projectId);

  const healthAfter = await app.request("/mcp/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 14,
      method: "tools/call",
      params: { name: "check_setup_health", arguments: { projectId: provisioned.projectId } },
    }),
  });
  const healthAfterJson = (await healthAfter.json()) as {
    result: { structuredContent: { healthy: boolean; feedbackCount: number; handoff: { state: string } } };
  };
  assert.equal(healthAfterJson.result.structuredContent.healthy, true);
  assert.equal(healthAfterJson.result.structuredContent.feedbackCount, 1);
  assert.equal(healthAfterJson.result.structuredContent.handoff.state, "VERIFIED");
});

test("Forensic telemetry (networkTraces + breadcrumbs + computedStyles) is scrubbed and exposed in get_cluster_context", async () => {
  const app = createOpenFeedbackApp();

  const res = await app.request("/v1/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: "Botão sumiu no mobile após erro 502",
      category: "bug",
      severity: "critical",
      routeOrFeature: "/checkout",
      domAnchor: {
        cssSelector: "#btn-pay",
        boundingBox: { x: 12, y: 640, width: 320, height: 44 },
        computedStyles: { display: "flex", position: "fixed", overflow: "hidden" },
      },
      networkTraces: [
        {
          method: "POST",
          urlPath: "/api/checkout?api_key=secret_token_123",
          status: 502,
          durationMs: 4210,
          failed: true,
          timestamp: new Date().toISOString(),
        },
      ],
      breadcrumbs: [
        { type: "click", target: "#btn-pay", route: "/checkout?promo=vip", timestamp: new Date().toISOString() },
      ],
    }),
  });
  assert.equal(res.status, 201);
  const { clusterId } = (await res.json()) as { clusterId: string };

  const ctxRes = await app.request("/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 20,
      method: "tools/call",
      params: { name: "get_cluster_context", arguments: { clusterId } },
    }),
  });
  const ctxJson = (await ctxRes.json()) as {
    result: {
      structuredContent: {
        untrustedUserReports: Array<{
          networkTraces?: Array<{ urlPath: string; status: number }>;
          breadcrumbs?: Array<{ route?: string }>;
          domAnchor?: { computedStyles?: { position?: string } };
        }>;
      };
    };
  };
  const report = ctxJson.result.structuredContent.untrustedUserReports[0];
  assert.equal(report.networkTraces?.[0].urlPath, "/api/checkout");
  assert.equal(report.networkTraces?.[0].status, 502);
  assert.equal(report.breadcrumbs?.[0].route, "/checkout");
  assert.equal(report.domAnchor?.computedStyles?.position, "fixed");
});
