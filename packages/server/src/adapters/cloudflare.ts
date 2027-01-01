import type { ExecutionContext } from "hono";
import { createOpenFeedbackApp } from "../app.js";

export interface CloudflareEnv {
  PUBLIC_BASE_URL?: string;
  OAUTH_ISSUER?: string;
  OPENFEEDBACK_API_TOKEN?: string;
  RETENTION_DAYS?: string;
  CORS_ORIGIN?: string;
}

let cachedApp: ReturnType<typeof createOpenFeedbackApp> | null = null;

export default {
  fetch(request: Request, env: CloudflareEnv, ctx?: ExecutionContext) {
    if (!cachedApp) {
      cachedApp = createOpenFeedbackApp({
        publicBaseUrl: env.PUBLIC_BASE_URL,
        oauthIssuer: env.OAUTH_ISSUER,
        apiBearerToken: env.OPENFEEDBACK_API_TOKEN,
        retentionDays: env.RETENTION_DAYS ? Number(env.RETENTION_DAYS) : 60,
        corsOrigin: env.CORS_ORIGIN ?? "*",
      });
    }
    return cachedApp.fetch(request, env, ctx);
  },
};
