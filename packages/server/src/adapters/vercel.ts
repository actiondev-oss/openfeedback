import { createOpenFeedbackApp } from "../app.js";

const app = createOpenFeedbackApp({
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined),
  oauthIssuer: process.env.OAUTH_ISSUER,
  apiBearerToken: process.env.OPENFEEDBACK_API_TOKEN,
  retentionDays: Number(process.env.RETENTION_DAYS ?? 60),
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
});

export const GET = app.fetch;
export const POST = app.fetch;
export const OPTIONS = app.fetch;
export default app;
