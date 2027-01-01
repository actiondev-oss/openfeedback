import {
  CheckSetupHealthInputSchema,
  MCP_ONBOARDING_TOOL_DEFINITIONS,
  StartOnboardingInputSchema,
  VerifyOnboardingInputSchema,
} from "@openfeedback/mcp-schema";
import type { JsonRpcRequest, JsonRpcResponse } from "./handler.js";
import type { OnboardingService } from "../onboarding/service.js";

function ok(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id, result };
}

function err(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown
): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message, data } };
}

function toolResult(payload: unknown, isError = false) {
  return {
    isError,
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

export async function handleOnboardingMcpRequest(
  req: JsonRpcRequest,
  onboarding: OnboardingService
): Promise<JsonRpcResponse> {
  const id = req.id ?? null;

  if (req.jsonrpc !== "2.0" || typeof req.method !== "string") {
    return err(id, -32600, "Invalid JSON-RPC 2.0 request");
  }

  switch (req.method) {
    case "initialize":
      return ok(id, {
        protocolVersion: "2026-07-28",
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: "openfeedback-onboarding-mcp",
          version: "0.1.0",
        },
      });

    case "ping":
    case "notifications/initialized":
      return ok(id, {});

    case "tools/list":
      return ok(id, { tools: MCP_ONBOARDING_TOOL_DEFINITIONS });

    case "tools/call": {
      const name = String(req.params?.name ?? "");
      const args = (req.params?.arguments ?? {}) as Record<string, unknown>;

      try {
        switch (name) {
          case "start_onboarding": {
            const parsed = StartOnboardingInputSchema.parse(args);
            const result = await onboarding.startOnboarding(parsed);
            return ok(id, toolResult(result));
          }
          case "verify_onboarding": {
            const parsed = VerifyOnboardingInputSchema.parse(args);
            const result = await onboarding.verifyOnboarding(parsed);
            return ok(id, toolResult(result));
          }
          case "check_setup_health": {
            const parsed = CheckSetupHealthInputSchema.parse(args);
            const result = await onboarding.checkSetupHealth(parsed);
            return ok(id, toolResult(result));
          }
          default:
            return err(id, -32601, `Unknown onboarding tool: ${name}`);
        }
      } catch (e) {
        return ok(
          id,
          toolResult(
            {
              error: "Validation or execution error",
              details: e instanceof Error ? e.message : String(e),
            },
            true
          )
        );
      }
    }

    default:
      return err(id, -32601, `Method not found: ${req.method}`);
  }
}
