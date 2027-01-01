import { Hono } from "hono";
import { cors } from "hono/cors";
import { SubmitFeedbackInputSchema } from "@openfeedback/mcp-schema";
import { handleMcpRequest, type JsonRpcRequest } from "./mcp/handler.js";
import { MemoryStorageAdapter } from "./storage/memory.js";
import type { StorageAdapter } from "./storage/types.js";

export interface OpenFeedbackAppConfig {
  storage?: StorageAdapter;
  publicBaseUrl?: string;
  oauthIssuer?: string;
  apiBearerToken?: string;
  retentionDays?: number;
  corsOrigin?: string;
}

export function createOpenFeedbackApp(config: OpenFeedbackAppConfig = {}) {
  const app = new Hono();
  const storage = config.storage ?? new MemoryStorageAdapter();
  const retentionDays = config.retentionDays ?? 60;
  const publicBaseUrl = (config.publicBaseUrl ?? "http://localhost:8787").replace(
    /\/+$/,
    ""
  );
  const oauthIssuer = (config.oauthIssuer ?? publicBaseUrl).replace(/\/+$/, "");

  app.use(
    "*",
    cors({
      origin: config.corsOrigin ?? "*",
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "Mcp-Session-Id"],
    })
  );

  // Health & Telemetry (ActionDev HTTP 200 OK style)
  app.get("/health", (c) =>
    c.json({
      status: "ok",
      service: "openfeedback",
      protocol: "mcp-2026-07-28-stateless",
      retentionDays,
    })
  );

  // RFC 9728 OAuth 2.1 Protected Resource Metadata (Meta Muse / Antigravity / Claude)
  app.get("/.well-known/oauth-protected-resource", (c) =>
    c.json({
      resource: `${publicBaseUrl}/mcp`,
      authorization_servers: [oauthIssuer],
      scopes_supported: [
        "feedback:write",
        "feedback:read",
        "feedback:read_technical",
        "feedback:draft",
        "feedback:manage",
      ],
      bearer_methods_supported: ["header"],
    })
  );

  // REST Ingestion Endpoint (for Web Component Widget)
  app.post("/v1/feedback", async (c) => {
    try {
      const body = await c.req.json();
      const parsed = SubmitFeedbackInputSchema.parse({
        ...body,
        channel: body?.channel ?? "web_widget",
      });
      const { item, cluster } = await storage.ingestFeedback(
        parsed,
        retentionDays
      );
      return c.json(
        {
          accepted: true,
          feedbackId: item.id,
          clusterId: cluster.id,
          piiRedactedCount: item.piiRedactedCount,
          expiresAt: item.expiresAt,
        },
        201
      );
    } catch (e) {
      return c.json(
        {
          error: "Invalid feedback payload",
          details: e instanceof Error ? e.message : String(e),
        },
        400
      );
    }
  });

  // Bidirectional MCP Stateless Streamable HTTP Endpoint
  app.post("/mcp", async (c) => {
    if (config.apiBearerToken) {
      const auth = c.req.header("Authorization") ?? "";
      if (auth !== `Bearer ${config.apiBearerToken}`) {
        c.header(
          "WWW-Authenticate",
          `Bearer resource_metadata="${publicBaseUrl}/.well-known/oauth-protected-resource"`
        );
        return c.json({ error: "Unauthorized" }, 401);
      }
    }

    let payload: JsonRpcRequest;
    try {
      payload = (await c.req.json()) as JsonRpcRequest;
    } catch {
      return c.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error" },
        },
        400
      );
    }

    const response = await handleMcpRequest(payload, {
      storage,
      retentionDays,
    });
    return c.json(response, 200);
  });

  return app;
}
