import { serve } from "@hono/node-server";
import { createOpenFeedbackApp } from "../app.js";

const port = Number(process.env.PORT ?? 8787);
const app = createOpenFeedbackApp({
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? `http://localhost:${port}`,
  oauthIssuer: process.env.OAUTH_ISSUER,
  apiBearerToken: process.env.OPENFEEDBACK_API_TOKEN,
  retentionDays: Number(process.env.RETENTION_DAYS ?? 60),
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
});

serve({ fetch: app.fetch, port }, (info) => {
  console.log(
    `[OpenFeedback] HTTP/2 200 OK listening on http://localhost:${info.port} (MCP: /mcp | Widget: /v1/feedback)`
  );
});
