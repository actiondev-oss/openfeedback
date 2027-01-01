import type { ExecutionContext } from "hono";
import { createOpenFeedbackApp } from "../app.js";
import { ResendEmailAdapter } from "../email/adapter.js";
import { D1DrizzleStorageAdapter, type D1DatabaseLike } from "../storage/d1.js";

export interface CloudflareEnv {
  DB?: D1DatabaseLike;
  PUBLIC_BASE_URL?: string;
  WEB_APP_BASE_URL?: string;
  OAUTH_ISSUER?: string;
  OPENFEEDBACK_API_TOKEN?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  HASH_PEPPER?: string;
  RETENTION_DAYS?: string;
  CORS_ORIGIN?: string;
}

export default {
  fetch(request: Request, env: CloudflareEnv, ctx?: ExecutionContext) {
    const app = createOpenFeedbackApp({
      storage: env.DB ? new D1DrizzleStorageAdapter(env.DB) : undefined,
      email: env.RESEND_API_KEY
        ? new ResendEmailAdapter(env.RESEND_API_KEY, env.EMAIL_FROM)
        : undefined,
      publicBaseUrl: env.PUBLIC_BASE_URL,
      webAppBaseUrl: env.WEB_APP_BASE_URL,
      oauthIssuer: env.OAUTH_ISSUER,
      apiBearerToken: env.OPENFEEDBACK_API_TOKEN,
      hashPepper: env.HASH_PEPPER,
      retentionDays: env.RETENTION_DAYS ? Number(env.RETENTION_DAYS) : 60,
      corsOrigin: env.CORS_ORIGIN ?? "*",
    });
    return app.fetch(request, env, ctx);
  },
};
