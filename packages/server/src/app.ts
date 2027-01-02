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
  buildSessionCookie,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  parseCookieValue,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  toPublicUser,
  verifyPassword,
  type HumanUserRecord,
} from "./auth/human-auth.js";
import {
  OAuth21Service,
  OAuthApproveSchema,
  OAuthRegisterSchema,
  OAuthTokenSchema,
} from "./auth/oauth21.js";
import {
  buildMcpServerCard,
  renderAgentSetupMd,
  renderLlmsTxt,
  renderMcpCardHtml,
  renderPublicProjectPageHtml,
  renderRobotsTxt,
  renderSitemapXml,
  submitIndexNow,
} from "./discovery/index.js";
import { ConsoleEmailAdapter, type EmailAdapter } from "./email/adapter.js";
import { handleMcpRequest, type JsonRpcRequest } from "./mcp/handler.js";
import { handleOnboardingMcpRequest } from "./mcp/onboarding-handler.js";
import { OnboardingService } from "./onboarding/service.js";
import {
  parseChangelogMarkdown,
  type ReleaseInfoConfig,
} from "./releases/changelog.js";
import { MemoryStorageAdapter } from "./storage/memory.js";
import type { StorageAdapter, TenantScope } from "./storage/types.js";

export interface EmbeddedAppAssets {
  indexHtml: string;
  appJs: string;
  stylesCss: string;
}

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
  appAssets?: EmbeddedAppAssets;
  releaseInfo?: ReleaseInfoConfig;
  fetchFn?: typeof fetch;
}

const AuthSetupBodySchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  orgName: z.string().min(2).max(120),
  projectName: z.string().min(2).max(120),
  siteOrigin: z.string().url().max(300),
});

const AuthLoginBodySchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
});

const AuthActivateBodySchema = z.object({
  token: z.string().min(10).max(200),
  name: z.string().min(2).max(120),
  password: z.string().min(8).max(128),
});

const CreateProjectBodySchema = z.object({
  name: z.string().min(1).max(120),
  allowedOrigins: z.array(z.string().min(1).max(255)).min(1).max(50),
});

const PatchClusterBodySchema = z.object({
  status: ClusterStatusSchema,
  prOrCommitUrl: z.string().url().optional(),
  notes: z.string().max(2000).optional(),
});

const PatchProjectBodySchema = z.object({
  name: z.string().min(1).max(120).optional(),
  allowedOrigins: z.array(z.string().min(1).max(255)).max(50).optional(),
  publicSlug: z.string().min(2).max(64).nullable().optional(),
  publicDiscoveryEnabled: z.boolean().optional(),
  publicIntakeMcpEnabled: z.boolean().optional(),
  publicDescription: z.string().max(600).nullable().optional(),
  websiteUrl: z.string().url().max(300).nullable().optional(),
  indexNowEnabled: z.boolean().optional(),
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

  const isHttps = publicBaseUrl.startsWith("https://");

  const getSessionUser = async (c: Context): Promise<HumanUserRecord | null> => {
    const token = parseCookieValue(c.req.header("Cookie"), SESSION_COOKIE_NAME);
    if (!token) return null;
    const session = await storage.getSessionByTokenHash(hashSessionToken(token));
    if (!session) return null;
    return storage.getUserById(session.userId);
  };

  const checkAdminAuth = async (c: Context): Promise<Response | null> => {
    const user = await getSessionUser(c);
    if (user) return null;

    const auth = c.req.header("Authorization") ?? "";
    const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";

    if (config.apiBearerToken) {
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
    }

    const userCount = await storage.countUsers();
    if (userCount > 0) {
      const isOAuthMatch = bearer ? Boolean(oauth.verifyAccessToken(bearer)) : false;
      if (!isOAuthMatch) {
        return c.json({ error: "Unauthorized" }, 401);
      }
    }
    return null;
  };

  // Health & Status
  app.get("/health", (c) =>
    c.json({
      status: "ok",
      service: "openfeedback",
      version: config.releaseInfo?.version ?? "0.1.0",
      protocol: "mcp-2026-07-28-stateless",
      multiTenant: true,
      retentionDays,
    })
  );

  // Release Please Live Version & Technical Changelog Endpoints
  const releaseVersion = config.releaseInfo?.version ?? "0.1.0";
  const releaseBuildId = config.releaseInfo?.buildId ?? releaseVersion;
  const changelogMarkdown = config.releaseInfo?.changelogMarkdown ?? "";
  const parsedReleases = changelogMarkdown ? parseChangelogMarkdown(changelogMarkdown) : [];

  app.get("/v1/version", (c) => {
    const latest = parsedReleases[0] ?? null;
    return c.json(
      {
        version: releaseVersion,
        buildId: releaseBuildId,
        releasedAt: latest?.date ?? null,
        latestHighlightsCount: latest
          ? latest.sections.reduce((acc, s) => acc + s.items.length, 0)
          : 0,
      },
      200,
      { "Cache-Control": "no-store, no-cache, must-revalidate" }
    );
  });

  app.get("/v1/changelog", (c) =>
    c.json(
      {
        currentVersion: releaseVersion,
        buildId: releaseBuildId,
        releases: parsedReleases,
        rawMarkdown: changelogMarkdown,
      },
      200,
      { "Cache-Control": "public, max-age=60" }
    )
  );

  // RFC-0007 Agent Discovery Stack (MCP Server Card, /setup.md, llms.txt, robots.txt, sitemap.xml, /f/:slug, IndexNow)
  app.get("/setup.md", (c) =>
    c.text(renderAgentSetupMd(publicBaseUrl), 200, {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    })
  );

  app.get("/.well-known/mcp/server-card.json", async (c) => {
    const publicProjects = await storage.listPublicDiscoveryProjects();
    return c.json(buildMcpServerCard(publicBaseUrl, publicProjects), 200);
  });

  app.get("/mcp", async (c) => {
    const accept = (c.req.header("Accept") ?? "").toLowerCase();
    if (accept.includes("text/event-stream")) {
      c.header("Allow", "POST, GET, OPTIONS");
      return c.json(
        {
          error: "method_not_allowed",
          message:
            "This stateless Streamable HTTP MCP server does not open server-initiated SSE streams on GET /mcp. Send JSON-RPC 2.0 requests via POST /mcp.",
        },
        405
      );
    }
    const publicProjects = await storage.listPublicDiscoveryProjects();
    if (accept.includes("text/html")) {
      return c.html(renderMcpCardHtml(publicBaseUrl, publicProjects), 200);
    }
    return c.json(buildMcpServerCard(publicBaseUrl, publicProjects), 200);
  });

  app.get("/llms.txt", async (c) => {
    const publicProjects = await storage.listPublicDiscoveryProjects();
    return c.text(renderLlmsTxt(publicBaseUrl, publicProjects), 200, {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    });
  });

  app.get("/robots.txt", async (c) => {
    const publicProjects = await storage.listPublicDiscoveryProjects();
    return c.text(renderRobotsTxt(publicBaseUrl, publicProjects.length > 0), 200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    });
  });

  app.get("/sitemap.xml", async (c) => {
    const publicProjects = await storage.listPublicDiscoveryProjects();
    if (!publicProjects.length) {
      return c.text("Not found", 404);
    }
    return c.text(renderSitemapXml(publicBaseUrl, publicProjects), 200, {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    });
  });

  app.get("/f/:slug", async (c) => {
    const slug = c.req.param("slug");
    const project = await storage.getProjectByPublicSlug(slug);
    if (!project) return c.text("Channel not found", 404);
    return c.html(renderPublicProjectPageHtml(publicBaseUrl, project), 200);
  });

  // Public Intake MCP Endpoint (strictly limited to submit_feedback + check_feedback_status)
  app.post("/mcp/public", async (c) => {
    const slug = c.req.query("slug");
    const publicProjects = await storage.listPublicDiscoveryProjects();
    const targetProject = slug
      ? publicProjects.find(
          (p) => p.publicSlug?.toLowerCase() === slug.toLowerCase() && p.publicIntakeMcpEnabled
        )
      : publicProjects.find((p) => p.publicIntakeMcpEnabled);

    if (!targetProject) {
      return c.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: {
            code: -32001,
            message: "Public intake MCP is not enabled for this channel.",
          },
        },
        403
      );
    }

    let payload: JsonRpcRequest;
    try {
      payload = (await c.req.json()) as JsonRpcRequest;
    } catch {
      return c.json(
        { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
        400
      );
    }

    const response = await handleMcpRequest(payload, {
      storage,
      retentionDays,
      mode: "public_intake",
      scope: { tenantId: targetProject.tenantId, projectId: targetProject.id },
    });
    return c.json(response, 200);
  });

  // Auto-IndexNow.org verification key file (GET /<32-hex-key>.txt)
  app.get("/:keyFile", async (c, next) => {
    const keyFile = c.req.param("keyFile");
    if (/^[a-f0-9]{32}\.txt$/i.test(keyFile)) {
      const key = keyFile.slice(0, -4);
      const project = await storage.getProjectByIndexNowKey(key);
      if (project) {
        return c.text(key, 200, { "Content-Type": "text/plain; charset=utf-8" });
      }
      return c.text("Not found", 404);
    }
    return next();
  });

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

  // Human Auth & First-Boot Setup Endpoints (RFC-0006)
  app.get("/v1/auth/status", async (c) => {
    const userCount = await storage.countUsers();
    const user = await getSessionUser(c);
    return c.json({
      initialized: userCount > 0,
      magicLinkEnabled: false,
      authenticated: Boolean(user),
      ...(user ? { user: toPublicUser(user) } : {}),
    });
  });

  app.post("/v1/auth/setup", async (c) => {
    const existingCount = await storage.countUsers();
    if (existingCount > 0) {
      return c.json({ error: "Instance already initialized" }, 409);
    }
    try {
      const parsed = AuthSetupBodySchema.parse(await c.req.json());
      const { tenant, project } = await storage.createTenantAndProject({
        email: parsed.email,
        orgName: parsed.orgName,
        projectName: parsed.projectName,
        siteOrigin: parsed.siteOrigin,
        retentionDays,
      });

      const nowIso = new Date().toISOString();
      const user: HumanUserRecord = {
        id: `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        email: parsed.email.toLowerCase().trim(),
        name: parsed.name.trim(),
        passwordHash: hashPassword(parsed.password),
        tenantId: tenant.id,
        role: "owner",
        complianceClearance: true,
        createdAt: nowIso,
      };
      await storage.createUser(user);

      const { token, tokenHash } = generateSessionToken();
      await storage.createSession({
        id: `ses_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
        createdAt: nowIso,
      });

      c.header("Set-Cookie", buildSessionCookie(token, isHttps));
      return c.json({ user: toPublicUser(user), tenant, project }, 201);
    } catch (e) {
      return c.json(
        { error: "Invalid setup payload", details: e instanceof Error ? e.message : String(e) },
        400
      );
    }
  });

  app.post("/v1/auth/login", async (c) => {
    try {
      const parsed = AuthLoginBodySchema.parse(await c.req.json());
      const user = await storage.getUserByEmail(parsed.email);
      if (!user || !verifyPassword(parsed.password, user.passwordHash)) {
        return c.json({ error: "Invalid email or password" }, 401);
      }
      const { token, tokenHash } = generateSessionToken();
      const nowIso = new Date().toISOString();
      await storage.createSession({
        id: `ses_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
        createdAt: nowIso,
      });
      c.header("Set-Cookie", buildSessionCookie(token, isHttps));
      return c.json({ authenticated: true, user: toPublicUser(user) }, 200);
    } catch (e) {
      return c.json(
        { error: "Invalid login payload", details: e instanceof Error ? e.message : String(e) },
        400
      );
    }
  });

  app.post("/v1/auth/logout", async (c) => {
    const token = parseCookieValue(c.req.header("Cookie"), SESSION_COOKIE_NAME);
    if (token) {
      await storage.deleteSessionByTokenHash(hashSessionToken(token));
    }
    c.header("Set-Cookie", buildSessionCookie("", isHttps, 0));
    return c.json({ loggedOut: true }, 200);
  });

  app.get("/v1/auth/me", async (c) => {
    const user = await getSessionUser(c);
    if (!user) return c.json({ error: "Unauthorized" }, 401);
    return c.json({ user: toPublicUser(user) }, 200);
  });

  app.get("/v1/auth/activate/:token", async (c) => {
    const token = c.req.param("token");
    const rec = await storage.getHumanActivationByTokenHash(hashSessionToken(token));
    if (!rec || rec.consumedAt || Date.parse(rec.expiresAt) <= Date.now()) {
      return c.json({ valid: false, error: "Invalid or expired activation link" }, 404);
    }
    return c.json({ valid: true, email: rec.email, orgName: rec.orgName }, 200);
  });

  app.post("/v1/auth/activate", async (c) => {
    try {
      const parsed = AuthActivateBodySchema.parse(await c.req.json());
      const rec = await storage.getHumanActivationByTokenHash(hashSessionToken(parsed.token));
      if (!rec || rec.consumedAt || Date.parse(rec.expiresAt) <= Date.now()) {
        return c.json({ error: "Invalid or expired activation token" }, 400);
      }

      const nowIso = new Date().toISOString();
      let user = await storage.getUserByEmail(rec.email);
      if (!user) {
        user = {
          id: `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
          email: rec.email.toLowerCase().trim(),
          name: parsed.name.trim(),
          passwordHash: hashPassword(parsed.password),
          tenantId: rec.tenantId,
          role: "owner",
          complianceClearance: true,
          createdAt: nowIso,
        };
        await storage.createUser(user);
      }

      await storage.consumeHumanActivation(rec.id, nowIso);

      const { token: sessToken, tokenHash } = generateSessionToken();
      await storage.createSession({
        id: `ses_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
        createdAt: nowIso,
      });

      c.header("Set-Cookie", buildSessionCookie(sessToken, isHttps));
      return c.json({ activated: true, user: toPublicUser(user) }, 201);
    } catch (e) {
      return c.json(
        { error: "Invalid activation payload", details: e instanceof Error ? e.message : String(e) },
        400
      );
    }
  });

  // Dashboard Metrics & Management API (RFC-0006)
  app.get("/v1/metrics/overview", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const projectId = c.req.query("projectId") || undefined;
    const overview = await storage.getMetricsOverview(projectId);
    return c.json(overview, 200);
  });

  app.get("/v1/metrics/timeseries", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const rawDays = Number(c.req.query("days") ?? 30);
    const days = Number.isFinite(rawDays) ? Math.max(1, Math.min(90, Math.floor(rawDays))) : 30;
    const projectId = c.req.query("projectId") || undefined;
    const points = await storage.getMetricsTimeseries(days, projectId);
    return c.json({ days, projectId: projectId ?? null, points }, 200);
  });

  app.get("/v1/clusters", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const statusParam = c.req.query("status");
    const severityParam = c.req.query("severity");
    const projectId = c.req.query("projectId") || undefined;
    const wantsCompliance = c.req.query("includeCompliance") === "true";
    const user = await getSessionUser(c);
    const includeCompliance = wantsCompliance && (user ? user.complianceClearance : true);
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
      includeCompliance,
      sinceDays: Number.isFinite(rawSince) ? Math.max(1, Math.min(365, Math.floor(rawSince))) : 30,
      limit: Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.floor(rawLimit))) : 50,
    });
    return c.json({ count: clusters.length, clusters }, 200);
  });

  app.get("/v1/clusters/:id", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const id = c.req.param("id");
    const wantsCompliance = c.req.query("includeCompliance") === "true";
    const user = await getSessionUser(c);
    const includeCompliance = wantsCompliance && (user ? user.complianceClearance : true);
    const cluster = await storage.getCluster(id, undefined, includeCompliance);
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
    const denied = await checkAdminAuth(c);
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
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const projects = await storage.listProjects();
    return c.json({ count: projects.length, projects }, 200);
  });

  app.post("/v1/projects", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    try {
      const parsed = CreateProjectBodySchema.parse(await c.req.json());
      const user = await getSessionUser(c);
      const existingProjects = await storage.listProjects();
      const tenantId = user?.tenantId ?? existingProjects[0]?.tenantId ?? "ten_default";
      const project = await storage.createProject({
        tenantId,
        name: parsed.name,
        allowedOrigins: parsed.allowedOrigins,
      });
      return c.json({ created: true, project }, 201);
    } catch (e) {
      return c.json(
        { error: "Invalid project payload", details: e instanceof Error ? e.message : String(e) },
        400
      );
    }
  });

  app.patch("/v1/projects/:id", async (c) => {
    const denied = await checkAdminAuth(c);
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

  app.post("/v1/projects/:id/indexnow/ping", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const id = c.req.param("id");
    const project = await storage.getProjectById(id);
    if (!project) return c.json({ error: "Project not found" }, 404);

    // 6-hour anti-spam cooldown unless explicitly forced
    const force = c.req.query("force") === "true";
    if (!force && project.indexNowLastSubmittedAt) {
      const elapsedMs = Date.now() - Date.parse(project.indexNowLastSubmittedAt);
      const cooldownMs = 6 * 60 * 60 * 1000;
      if (elapsedMs >= 0 && elapsedMs < cooldownMs) {
        return c.json(
          {
            submitted: false,
            cooldownActive: true,
            retryAfterSeconds: Math.ceil((cooldownMs - elapsedMs) / 1000),
            lastSubmittedAt: project.indexNowLastSubmittedAt,
          },
          429
        );
      }
    }

    const result = await submitIndexNow({
      publicBaseUrl,
      project,
      fetchFn: config.fetchFn,
    });
    if (result.submitted) {
      await storage.markIndexNowSubmitted(project.id, new Date().toISOString());
    }
    return c.json(result, result.submitted ? 200 : 400);
  });

  // Operational Bidirectional MCP Stateless Streamable HTTP Endpoint
  app.post("/mcp", async (c) => {
    const denied = await checkAdminAuth(c);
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

  // Embedded Web Panel (@openfeedback/app SPA + assets — RFC-0006)
  if (config.appAssets) {
    const { indexHtml, appJs, stylesCss } = config.appAssets;
    app.get("/assets/app.js", (c) =>
      c.text(appJs, 200, {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      })
    );
    app.get("/assets/styles.css", (c) =>
      c.text(stylesCss, 200, {
        "Content-Type": "text/css; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      })
    );
    app.get("*", (c) => {
      const p = c.req.path;
      if (
        p.startsWith("/v1/") ||
        p.startsWith("/mcp") ||
        p.startsWith("/.well-known/") ||
        p === "/health" ||
        p === "/widget.js"
      ) {
        return c.json({ error: "Not found" }, 404);
      }
      return c.html(indexHtml, 200);
    });
  }

  return app;
}
