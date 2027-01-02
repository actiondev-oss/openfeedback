import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import {
  hashSessionToken,
  parseCookieValue,
  SESSION_COOKIE_NAME,
  type HumanUserRecord,
} from "./auth/human-auth.js";
import { OAuth21Service } from "./auth/oauth21.js";
import { DomainEventBus } from "./domain/events/bus.js";
import { ConsoleEmailAdapter, type EmailAdapter } from "./email/adapter.js";
import { handleMcpRequest, type JsonRpcRequest } from "./mcp/handler.js";
import { OnboardingService } from "./onboarding/service.js";
import { registerAuthOAuthSlice } from "./slices/auth-oauth/routes.js";
import { registerDiscoverySlice } from "./slices/discovery/routes.js";
import { registerIngestionSlice } from "./slices/ingestion/routes.js";
import { registerMetricsSlice } from "./slices/metrics/routes.js";
import { registerOnboardingSlice } from "./slices/onboarding/routes.js";
import { registerProjectsSlice } from "./slices/projects/routes.js";
import type { SliceDeps } from "./slices/shared/context.js";
import { registerTriageClustersSlice } from "./slices/triage-clusters/routes.js";
import { MemoryStorageAdapter } from "./storage/memory.js";
import type { StorageAdapter } from "./storage/types.js";

export { DomainEventBus } from "./domain/events/bus.js";
export type { DomainEvent, DomainEventOf, DomainEventType } from "./domain/events/types.js";

export interface EmbeddedAppAssets {
  indexHtml: string;
  appJs: string;
  stylesCss: string;
}

export interface OpenFeedbackAppConfig {
  storage?: StorageAdapter;
  email?: EmailAdapter;
  eventBus?: DomainEventBus;
  publicBaseUrl?: string;
  webAppBaseUrl?: string;
  oauthIssuer?: string;
  apiBearerToken?: string;
  retentionDays?: number;
  corsOrigin?: string;
  hashPepper?: string;
  widgetJsContent?: string;
  appAssets?: EmbeddedAppAssets;
  fetchFn?: typeof fetch;
}

/**
 * Composition Root for `@openfeedback/server`.
 * Wires shared infrastructure (storage, email, OAuth 2.1, DomainEventBus)
 * and mounts independent Vertical Slices (see `ARCHITECTURE.md`).
 */
export function createOpenFeedbackApp(config: OpenFeedbackAppConfig = {}) {
  const app = new Hono();
  const storage = config.storage ?? new MemoryStorageAdapter();
  const email = config.email ?? new ConsoleEmailAdapter();
  const events = config.eventBus ?? new DomainEventBus();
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
  const isHttps = publicBaseUrl.startsWith("https://");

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

  const deps: SliceDeps = {
    storage,
    email,
    oauth,
    onboarding,
    events,
    retentionDays,
    publicBaseUrl,
    oauthIssuer,
    isHttps,
    fetchFn: config.fetchFn,
    getSessionUser,
    checkAdminAuth,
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

  // Same-origin compiled @openfeedback/widget bundle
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

  // Mount Vertical Slices (order preserved so specific routes match before /:keyFile and SPA fallback)
  registerAuthOAuthSlice(app, deps);
  registerOnboardingSlice(app, deps);
  registerIngestionSlice(app, deps);
  registerMetricsSlice(app, deps);
  registerTriageClustersSlice(app, deps);
  registerProjectsSlice(app, deps);
  registerDiscoverySlice(app, deps);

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
