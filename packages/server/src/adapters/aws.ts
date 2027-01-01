import { handle } from "hono/aws-lambda";
import { createOpenFeedbackApp } from "../app.js";

const app = createOpenFeedbackApp({
  publicBaseUrl: process.env.PUBLIC_BASE_URL,
  oauthIssuer: process.env.OAUTH_ISSUER,
  apiBearerToken: process.env.OPENFEEDBACK_API_TOKEN,
  retentionDays: Number(process.env.RETENTION_DAYS ?? 60),
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
});

export const handler = handle(app);
