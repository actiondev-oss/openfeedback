import type { Hono } from "hono";
import {
  buildMcpServerCard,
  renderAgentSetupMd,
  renderLlmsTxt,
  renderMcpCardHtml,
  renderPublicProjectPageHtml,
  renderRobotsTxt,
  renderSitemapXml,
} from "../../discovery/index.js";
import { handleMcpRequest, type JsonRpcRequest } from "../../mcp/handler.js";
import type { SliceDeps } from "../shared/context.js";

export function registerDiscoverySlice(app: Hono, deps: SliceDeps): void {
  const { storage, publicBaseUrl, retentionDays } = deps;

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
}
