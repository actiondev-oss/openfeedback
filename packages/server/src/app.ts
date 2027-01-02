import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import {
  CheckFeedbackStatusInputSchema,
  ClusterStatusSchema,
  FeedbackSeveritySchema,
  StartOnboardingInputSchema,
  SubmitFeedbackInputSchema,
  VerifyOnboardingInputSchema,
} from "@openfeedback/mcp-schema";
import { z } from "zod";
import {
  OAuth21Service,
  OAuthApproveSchema,
  OAuthRegisterSchema,
  OAuthTokenSchema,
} from "./auth/oauth21.js";
import { ConsoleEmailAdapter, type EmailAdapter } from "./email/adapter.js";
import { handleMcpRequest, type JsonRpcRequest } from "./mcp/handler.js";
import { handleOnboardingMcpRequest } from "./mcp/onboarding-handler.js";
import { OnboardingService } from "./onboarding/service.js";
import { MemoryStorageAdapter } from "./storage/memory.js";
import type { StorageAdapter, TenantScope } from "./storage/types.js";

export interface OpenFeedbackAppConfig {
  storage?: StorageAdapter;
  email?: EmailAdapter;
  publicBaseUrl?: string;
  webAppBaseUrl?: string;
  oauthIssuer?: string;
  apiBearerToken?: string;
  retentionDays?: number;
  corsOrigin?: string;
  hashPepper?: string;
  widgetJsContent?: string;
}

const PatchClusterBodySchema = z.object({
  status: ClusterStatusSchema,
  prOrCommitUrl: z.string().url().optional(),
  notes: z.string().max(2000).optional(),
});

const PatchProjectBodySchema = z.object({
  name: z.string().min(1).max(120).optional(),
  allowedOrigins: z.array(z.string().min(1).max(255)).max(50).optional(),
});

export function createOpenFeedbackApp(config: OpenFeedbackAppConfig = {}) {
  const app = new Hono();
  const storage = config.storage ?? new MemoryStorageAdapter();
  const email = config.email ?? new ConsoleEmailAdapter();
  const retentionDays = config.retentionDays ?? 60;
  const publicBaseUrl = (config.publicBaseUrl ?? "http://localhost:8787").replace(
    /\/+$/,
    ""
  );
  const webAppBaseUrl = (config.webAppBaseUrl ?? "https://openfeedback.pages.dev").replace(
    /\/+$/,
    ""
  );
  const oauthIssuer = (config.oauthIssuer ?? publicBaseUrl).replace(/\/+$/, "");

  const oauth = new OAuth21Service();
  const onboarding = new OnboardingService({
    storage,
    email,
    publicBaseUrl,
    webAppBaseUrl,
    retentionDays,
    hashPepper: config.hashPepper,
  });

  app.use(
    "*",
    cors({
      origin: config.corsOrigin ?? "*",
      allowMethods: ["GET", "POST", "PATCH", "OPTIONS"],
      allowHeaders: [
        "Content-Type",
        "Authorization",
        "Mcp-Session-Id",
        "X-OpenFeedback-Key",
      ],
    })
  );

  const checkAdminAuth = (c: Context): Response | null => {
    if (!config.apiBearerToken) return null;
    const auth = c.req.header("Authorization") ?? "";
    const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    const isStaticMatch = bearer === config.apiBearerToken;
    const isOAuthMatch = bearer ? Boolean(oauth.verifyAccessToken(bearer)) : false;
    if (!isStaticMatch && !isOAuthMatch) {
      c.header(
        "WWW-Authenticate",
        `Bearer resource_metadata="${publicBaseUrl}/.well-known/oauth-protected-resource"`
      );
      return c.json({ error: "Unauthorized" }, 401);
    }
    return null;
  };

  // Health & Status
  app.get("/health", (c) =>
    c.json({
      status: "ok",
      service: "openfeedback",
      protocol: "mcp-2026-07-28-stateless",
      multiTenant: true,
      retentionDays,
    })
  );

  // RFC 9728 OAuth 2.1 Protected Resource Metadata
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

  // RFC 8414 OAuth 2.1 Authorization Server Metadata (PKCE S256 + RFC 7591 DCR)
  app.get("/.well-known/oauth-authorization-server", (c) =>
    c.json(oauth.getMetadata(oauthIssuer))
  );

  app.post("/oauth/register", async (c) => {
    try {
      const parsed = OAuthRegisterSchema.parse(await c.req.json());
      const client = oauth.registerClient(parsed);
      return c.json(
        {
          client_id: client.clientId,
          client_name: client.clientName,
          redirect_uris: client.redirectUris,
          token_endpoint_auth_method: "none",
        },
        201
      );
    } catch (e) {
      return c.json(
        { error: "invalid_client_metadata", details: e instanceof Error ? e.message : String(e) },
        400
      );
    }
  });

  app.post("/oauth/authorize/approve", async (c) => {
    try {
      const parsed = OAuthApproveSchema.parse(await c.req.json());
      const res = oauth.approveAuthorization(parsed);
      return c.json(res, 200);
    } catch (e) {
      return c.json(
        { error: "invalid_request", details: e instanceof Error ? e.message : String(e) },
        400
      );
    }
  });

  app.post("/oauth/token", async (c) => {
    try {
      const body = await c.req.json();
      const parsed = OAuthTokenSchema.parse(body);
      const tokenRes = await oauth.exchangeToken(parsed);
      return c.json(tokenRes, 200);
    } catch (e) {
      return c.json(
        { error: "invalid_grant", error_description: e instanceof Error ? e.message : String(e) },
        400
      );
    }
  });

  // Symmetric REST Onboarding Endpoints (used by Web App /onboarding)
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
      return c.json(res, res.verified ? 200 : 400);
    } catch (e) {
      return c.json(
        { error: "Invalid verification payload", details: e instanceof Error ? e.message : String(e) },
        400
      );
    }
  });

  app.get("/v1/onboarding/magic/:token", async (c) => {
    const token = c.req.param("token");
    const res = await onboarding.consumeMagicToken(token);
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

  // Multi-Tenant REST Ingestion Endpoint (for Web Component Widget)
  app.post("/v1/feedback", async (c) => {
    try {
      let scope: TenantScope | undefined;
      const widgetKey = c.req.header("X-OpenFeedback-Key");
      if (widgetKey) {
        const project = await storage.getProjectByWidgetKey(widgetKey);
        if (!project) {
          return c.json({ error: "Unknown X-OpenFeedback-Key" }, 401);
        }
        scope = { tenantId: project.tenantId, projectId: project.id };
      }

      const body = await c.req.json();
      const parsed = SubmitFeedbackInputSchema.parse({
        ...body,
        channel: body?.channel ?? "web_widget",
        identityMode: body?.identityMode ?? "anonymous",
      });
      const { item, cluster, protocolCode, claimSecret } = await storage.ingestFeedback(
        parsed,
        retentionDays,
        scope
      );
      return c.json(
        {
          accepted: true,
          tenantId: item.tenantId,
          projectId: item.projectId,
          feedbackId: item.id,
          clusterId: cluster.id,
          identityMode: item.identityMode,
          sensitivity: item.sensitivity,
          piiRedactedCount: item.piiRedactedCount,
          expiresAt: item.expiresAt,
          ...(protocolCode ? { protocolCode, claimSecret } : {}),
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

  // Public Blind Protocol Status Check (RFC-0002)
  app.post("/v1/feedback/status", async (c) => {
    try {
      const parsed = CheckFeedbackStatusInputSchema.parse(await c.req.json());
      const res = await storage.checkFeedbackStatus(parsed.protocolCode, parsed.claimSecret);
      return c.json(res, res.found ? 200 : 404);
    } catch (e) {
      return c.json(
        {
          error: "Invalid status query",
          details: e instanceof Error ? e.message : String(e),
        },
        400
      );
    }
  });

  // Same-origin compiled @openfeedback/widget bundle (RFC-0007)
  app.get("/widget.js", (c) => {
    if (!config.widgetJsContent) {
      return c.text("// @openfeedback/widget bundle not configured on this server\n", 404, {
        "Content-Type": "application/javascript; charset=utf-8",
      });
    }
    return c.text(config.widgetJsContent, 200, {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    });
  });

  // Dashboard Metrics & Management API (RFC-0007)
  app.get("/v1/metrics/overview", async (c) => {
    const denied = checkAdminAuth(c);
    if (denied) return denied;
    const projectId = c.req.query("projectId") || undefined;
    const overview = await storage.getMetricsOverview(projectId);
    return c.json(overview, 200);
  });

  app.get("/v1/metrics/timeseries", async (c) => {
    const denied = checkAdminAuth(c);
    if (denied) return denied;
    const rawDays = Number(c.req.query("days") ?? 30);
    const days = Number.isFinite(rawDays) ? Math.max(1, Math.min(90, Math.floor(rawDays))) : 30;
    const projectId = c.req.query("projectId") || undefined;
    const points = await storage.getMetricsTimeseries(days, projectId);
    return c.json({ days, projectId: projectId ?? null, points }, 200);
  });

  app.get("/v1/clusters", async (c) => {
    const denied = checkAdminAuth(c);
    if (denied) return denied;
    const statusParam = c.req.query("status");
    const severityParam = c.req.query("severity");
    const projectId = c.req.query("projectId") || undefined;
    const rawSince = Number(c.req.query("sinceDays") ?? 30);
    const rawLimit = Number(c.req.query("limit") ?? 50);

    const status = statusParam ? ClusterStatusSchema.safeParse(statusParam) : null;
    if (status && !status.success) {
      return c.json({ error: "Invalid status filter" }, 400);
    }
    const severity = severityParam ? FeedbackSeveritySchema.safeParse(severityParam) : null;
    if (severity && !severity.success) {
      return c.json({ error: "Invalid severity filter" }, 400);
    }

    const clusters = await storage.listClusters({
      projectId,
      status: status?.success ? status.data : undefined,
      severity: severity?.success ? severity.data : undefined,
      sinceDays: Number.isFinite(rawSince) ? Math.max(1, Math.min(365, Math.floor(rawSince))) : 30,
      limit: Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.floor(rawLimit))) : 50,
    });
    return c.json({ count: clusters.length, clusters }, 200);
  });

  app.get("/v1/clusters/:id", async (c) => {
    const denied = checkAdminAuth(c);
    if (denied) return denied;
    const id = c.req.param("id");
    const cluster = await storage.getCluster(id);
    if (!cluster) return c.json({ error: "Cluster not found" }, 404);
    const items = await storage.getClusterItems(id, 50);

    // OWASP MCP06 data-channel separation
    const trustedTelemetry = items.map((item) => ({
      feedbackId: item.id,
      createdAt: item.createdAt,
      channel: item.channel,
      severity: item.severity,
      routeOrFeature: item.routeOrFeature,
      domAnchor: item.domAnchor,
      consoleErrors: item.consoleErrors,
      networkTraces: item.networkTraces,
      breadcrumbs: item.breadcrumbs,
      piiRedactedCount: item.piiRedactedCount,
      injectionRiskScore: item.injectionRiskScore ?? 0,
      quarantined: Boolean(item.quarantined),
    }));

    const untrustedUserReports = items.map((item) => ({
      feedbackId: item.id,
      createdAt: item.createdAt,
      channel: item.channel,
      quarantined: Boolean(item.quarantined),
      summary: item.sanitizedSummary,
    }));

    return c.json({ cluster, trustedTelemetry, untrustedUserReports }, 200);
  });

  app.patch("/v1/clusters/:id", async (c) => {
    const denied = checkAdminAuth(c);
    if (denied) return denied;
    const id = c.req.param("id");
    try {
      const parsed = PatchClusterBodySchema.parse(await c.req.json());
      const updated = await storage.updateClusterStatus(
        id,
        parsed.status,
        parsed.prOrCommitUrl,
        parsed.notes
      );
      if (!updated) return c.json({ error: "Cluster not found" }, 404);
      return c.json({ updated: true, cluster: updated }, 200);
    } catch (e) {
      return c.json(
        { error: "Invalid cluster update payload", details: e instanceof Error ? e.message : String(e) },
        400
      );
    }
  });

  app.get("/v1/projects", async (c) => {
    const denied = checkAdminAuth(c);
    if (denied) return denied;
    const projects = await storage.listProjects();
    return c.json({ count: projects.length, projects }, 200);
  });

  app.patch("/v1/projects/:id", async (c) => {
    const denied = checkAdminAuth(c);
    if (denied) return denied;
    const id = c.req.param("id");
    try {
      const parsed = PatchProjectBodySchema.parse(await c.req.json());
      const updated = await storage.updateProject(id, parsed);
      if (!updated) return c.json({ error: "Project not found" }, 404);
      return c.json({ updated: true, project: updated }, 200);
    } catch (e) {
      return c.json(
        { error: "Invalid project update payload", details: e instanceof Error ? e.message : String(e) },
        400
      );
    }
  });

  // Operational Bidirectional MCP Stateless Streamable HTTP Endpoint
  app.post("/mcp", async (c) => {
    const denied = checkAdminAuth(c);
    if (denied) return denied;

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
