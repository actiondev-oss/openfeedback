import type { Hono } from "hono";
import {
  StartOnboardingInputSchema,
  VerifyOnboardingInputSchema,
} from "@openfeedback/mcp-schema";
import type { JsonRpcRequest } from "../../mcp/handler.js";
import { handleOnboardingMcpRequest } from "../../mcp/onboarding-handler.js";
import type { SliceDeps } from "../shared/context.js";

export function registerOnboardingSlice(app: Hono, deps: SliceDeps): void {
  const { onboarding, events } = deps;

  app.post("/v1/onboarding/start", async (c) => {
    try {
      const parsed = StartOnboardingInputSchema.parse(await c.req.json());
      const res = await onboarding.startOnboarding(parsed);
      const status = res.handoff.state === "BLOCKED" ? 429 : 201;
      return c.json(res, status);
    } catch (e) {
      return c.json(
        { error: "Invalid onboarding payload", details: e instanceof Error ? e.message : String(e) },
        400
      );
    }
  });

  app.post("/v1/onboarding/verify", async (c) => {
    try {
      const parsed = VerifyOnboardingInputSchema.parse(await c.req.json());
      const res = await onboarding.verifyOnboarding(parsed);
      if (res.verified && res.tenantId && res.projectId) {
        await events.emit({
          type: "TenantProvisioned",
          occurredAt: new Date().toISOString(),
          payload: {
            tenantId: res.tenantId,
            projectId: res.projectId,
            source: "agent_onboarding",
          },
        });
      }
      return c.json(res, res.verified ? 200 : 400);
    } catch (e) {
      return c.json(
        {
          error: "Invalid verification payload",
          details: e instanceof Error ? e.message : String(e),
        },
        400
      );
    }
  });

  app.get("/v1/onboarding/magic/:token", async (c) => {
    const token = c.req.param("token");
    const res = await onboarding.consumeMagicToken(token);
    if (res.verified && res.tenantId && res.projectId) {
      await events.emit({
        type: "TenantProvisioned",
        occurredAt: new Date().toISOString(),
        payload: {
          tenantId: res.tenantId,
          projectId: res.projectId,
          source: "agent_onboarding",
        },
      });
    }
    return c.json(res, res.verified ? 200 : 400);
  });

  // Bootstrap MCP Endpoint (Agent-Native Self-Setup: start_onboarding, verify_onboarding, check_setup_health)
  app.post("/mcp/onboarding", async (c) => {
    let payload: JsonRpcRequest;
    try {
      payload = (await c.req.json()) as JsonRpcRequest;
    } catch {
      return c.json(
        { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
        400
      );
    }
    const response = await handleOnboardingMcpRequest(payload, onboarding);
    return c.json(response, 200);
  });
}
