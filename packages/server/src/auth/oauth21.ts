import { z } from "zod";

export interface OAuthClientRecord {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  createdAt: string;
}

export interface OAuthAuthCodeRecord {
  code: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  tenantId: string;
  projectId: string;
  scopes: string[];
  expiresAt: number;
  used: boolean;
}

export interface OAuthAccessTokenRecord {
  token: string;
  clientId: string;
  tenantId: string;
  projectId: string;
  scopes: string[];
  expiresAt: number;
}

export const OAuthRegisterSchema = z.object({
  client_name: z.string().min(1).max(120).default("mcp-client"),
  redirect_uris: z.array(z.string().url()).min(1).max(5),
});

export const OAuthApproveSchema = z.object({
  client_id: z.string().min(1),
  redirect_uri: z.string().url(),
  code_challenge: z.string().min(32).max(128),
  code_challenge_method: z.literal("S256"),
  tenant_id: z.string().min(1).default("ten_default"),
  project_id: z.string().min(1).default("prj_default"),
  scope: z.string().default("feedback:read feedback:write feedback:draft"),
  state: z.string().optional(),
});

export const OAuthTokenSchema = z.object({
  grant_type: z.literal("authorization_code"),
  client_id: z.string().min(1),
  code: z.string().min(1),
  redirect_uri: z.string().url(),
  code_verifier: z.string().min(43).max(128),
});

function randomHex(bytesLen: number): string {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function computePkceS256(codeVerifier: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(codeVerifier)
  );
  return base64UrlEncode(new Uint8Array(digest));
}

/**
 * Lightweight OAuth 2.1 + PKCE (S256) + RFC 7591 Dynamic Client Registration server
 * built purely on Web Standards Crypto (runs on Cloudflare Workers, Vercel, AWS, Node).
 */
export class OAuth21Service {
  private clients = new Map<string, OAuthClientRecord>();
  private codes = new Map<string, OAuthAuthCodeRecord>();
  private tokens = new Map<string, OAuthAccessTokenRecord>();

  getMetadata(issuer: string) {
    const base = issuer.replace(/\/+$/, "");
    return {
      issuer: base,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/oauth/token`,
      registration_endpoint: `${base}/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: [
        "feedback:write",
        "feedback:read",
        "feedback:read_technical",
        "feedback:draft",
        "feedback:manage",
      ],
    };
  }

  registerClient(input: z.infer<typeof OAuthRegisterSchema>): OAuthClientRecord {
    const client: OAuthClientRecord = {
      clientId: `of_cli_${randomHex(10)}`,
      clientName: input.client_name,
      redirectUris: input.redirect_uris,
      createdAt: new Date().toISOString(),
    };
    this.clients.set(client.clientId, client);
    return client;
  }

  approveAuthorization(input: z.infer<typeof OAuthApproveSchema>): {
    code: string;
    redirectUrl: string;
  } {
    const client = this.clients.get(input.client_id);
    if (!client) throw new Error("Unknown client_id");
    if (!client.redirectUris.includes(input.redirect_uri)) {
      throw new Error("redirect_uri not registered for client");
    }

    const code = `of_code_${randomHex(16)}`;
    this.codes.set(code, {
      code,
      clientId: client.clientId,
      redirectUri: input.redirect_uri,
      codeChallenge: input.code_challenge,
      tenantId: input.tenant_id,
      projectId: input.project_id,
      scopes: input.scope.split(/\s+/).filter(Boolean),
      expiresAt: Date.now() + 5 * 60 * 1000, // 5 min
      used: false,
    });

    const url = new URL(input.redirect_uri);
    url.searchParams.set("code", code);
    if (input.state) url.searchParams.set("state", input.state);

    return { code, redirectUrl: url.toString() };
  }

  async exchangeToken(input: z.infer<typeof OAuthTokenSchema>): Promise<{
    access_token: string;
    token_type: "Bearer";
    expires_in: number;
    scope: string;
  }> {
    const rec = this.codes.get(input.code);
    if (!rec || rec.used || Date.now() > rec.expiresAt) {
      throw new Error("Invalid or expired authorization code");
    }
    if (rec.clientId !== input.client_id || rec.redirectUri !== input.redirect_uri) {
      throw new Error("Client or redirect_uri mismatch");
    }

    const computedChallenge = await computePkceS256(input.code_verifier);
    if (computedChallenge !== rec.codeChallenge) {
      throw new Error("PKCE S256 verification failed");
    }

    rec.used = true;
    const expiresIn = 3600; // 1 hour
    const token = `of_at_${randomHex(24)}`;
    this.tokens.set(token, {
      token,
      clientId: rec.clientId,
      tenantId: rec.tenantId,
      projectId: rec.projectId,
      scopes: rec.scopes,
      expiresAt: Date.now() + expiresIn * 1000,
    });

    return {
      access_token: token,
      token_type: "Bearer",
      expires_in: expiresIn,
      scope: rec.scopes.join(" "),
    };
  }

  verifyAccessToken(bearerToken: string): OAuthAccessTokenRecord | null {
    const rec = this.tokens.get(bearerToken);
    if (!rec) return null;
    if (Date.now() > rec.expiresAt) {
      this.tokens.delete(bearerToken);
      return null;
    }
    return rec;
  }
}
