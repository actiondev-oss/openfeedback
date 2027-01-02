import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { createOpenFeedbackApp, type EmbeddedAppAssets } from "../app.js";
import { NodeSqliteStorageAdapter } from "../storage/sqlite.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 8787);
const dataDir = process.env.DATA_DIR ?? "./data";
const databasePath = process.env.DATABASE_PATH ?? join(dataDir, "openfeedback.db");

const storage = new NodeSqliteStorageAdapter(databasePath);

// Resolve compiled @openfeedback/widget bundle for same-origin /widget.js
const widgetCandidates = [
  resolve(__dirname, "../../../widget/dist/index.js"),
  resolve(process.cwd(), "packages/widget/dist/index.js"),
];
let widgetJsContent: string | undefined;
for (const candidate of widgetCandidates) {
  if (existsSync(candidate)) {
    widgetJsContent = readFileSync(candidate, "utf8");
    break;
  }
}

// Resolve compiled @openfeedback/app SPA assets for embedded panel (/)
const appDirCandidates = [
  resolve(__dirname, "../../../app/dist"),
  resolve(process.cwd(), "packages/app/dist"),
];
let appAssets: EmbeddedAppAssets | undefined;
for (const dir of appDirCandidates) {
  const indexPath = join(dir, "index.html");
  const jsPath = join(dir, "assets/app.js");
  const cssPath = join(dir, "assets/styles.css");
  if (existsSync(indexPath) && existsSync(jsPath) && existsSync(cssPath)) {
    appAssets = {
      indexHtml: readFileSync(indexPath, "utf8"),
      appJs: readFileSync(jsPath, "utf8"),
      stylesCss: readFileSync(cssPath, "utf8"),
    };
    break;
  }
}

// Resolve Release Please version + CHANGELOG.md for /v1/version & /v1/changelog
const manifestCandidates = [
  resolve(__dirname, "../../../../.release-please-manifest.json"),
  resolve(process.cwd(), ".release-please-manifest.json"),
];
let releaseVersion = process.env.OPENFEEDBACK_VERSION ?? "0.1.0";
for (const candidate of manifestCandidates) {
  if (existsSync(candidate)) {
    try {
      const parsed = JSON.parse(readFileSync(candidate, "utf8")) as Record<string, string>;
      if (parsed["."]) releaseVersion = parsed["."];
      break;
    } catch {
      // ignore malformed manifest
    }
  }
}

const changelogCandidates = [
  resolve(__dirname, "../../../../CHANGELOG.md"),
  resolve(process.cwd(), "CHANGELOG.md"),
];
let changelogMarkdown = "";
for (const candidate of changelogCandidates) {
  if (existsSync(candidate)) {
    changelogMarkdown = readFileSync(candidate, "utf8");
    break;
  }
}
const releaseBuildId =
  process.env.OPENFEEDBACK_BUILD_ID ?? process.env.GIT_SHA ?? releaseVersion;

const publicBaseUrl = process.env.PUBLIC_BASE_URL ?? `http://localhost:${port}`;
const app = createOpenFeedbackApp({
  storage,
  publicBaseUrl,
  webAppBaseUrl: process.env.WEB_APP_BASE_URL ?? publicBaseUrl,
  oauthIssuer: process.env.OAUTH_ISSUER,
  apiBearerToken: process.env.OPENFEEDBACK_API_TOKEN,
  retentionDays: Number(process.env.RETENTION_DAYS ?? 60),
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  widgetJsContent,
  appAssets,
  releaseInfo: {
    version: releaseVersion,
    buildId: releaseBuildId,
    changelogMarkdown,
  },
});

serve({ fetch: app.fetch, port }, (info) => {
  console.log(
    `[OpenFeedback] Listening on http://localhost:${info.port} (Panel: ${appAssets ? "/" : "disabled"} | DB: ${storage.getPath()} | MCP: /mcp | Widget: /widget.js)`
  );
});
