import type { Hono } from "hono";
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
} from "../../auth/human-auth.js";
import {
  OAuthApproveSchema,
  OAuthRegisterSchema,
  OAuthTokenSchema,
} from "../../auth/oauth21.js";
import type { SliceDeps } from "../shared/context.js";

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

export function registerAuthOAuthSlice(app: Hono, deps: SliceDeps): void {
  const { storage, oauth, events, publicBaseUrl, oauthIssuer, retentionDays, isHttps, getSessionUser } =
    deps;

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

      await events.emit({
        type: "TenantProvisioned",
        occurredAt: nowIso,
        payload: {
          tenantId: tenant.id,
          projectId: project.id,
          source: "first_boot_setup",
        },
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
}
