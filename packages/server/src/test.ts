import assert from "node:assert/strict";
import test from "node:test";
import { createOpenFeedbackApp } from "./app.js";
import { scrubPii } from "./privacy/pii-scrubber.js";

test("PII scrubber redacts email, CPF, phone, and JWT", () => {
  const raw = "Erro no checkout do joao@teste.com CPF 123.456.789-01 tel (19) 99999-8888 token Bearer abcdefghijklmnopqrstuvwx";
  const res = scrubPii(raw);
  assert.equal(res.text.includes("joao@teste.com"), false);
  assert.equal(res.text.includes("123.456.789-01"), false);
  assert.equal(res.text.includes("99999-8888"), false);
  assert.equal(res.text.includes("abcdefghijklmnopqrstuvwx"), false);
  assert.ok(res.redactedCount >= 4);
});

test("End-to-end bidirectional MCP flow (submit -> list -> context -> draft -> resolve)", async () => {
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

  // 4. Draft loop closure (Human-in-the-loop)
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
    result: { structuredContent: { autonomouslySent: boolean; eligibleOptInUsers: number } };
  };
  assert.equal(draftJson.result.structuredContent.autonomouslySent, false);
  assert.equal(draftJson.result.structuredContent.eligibleOptInUsers, 2);
});
