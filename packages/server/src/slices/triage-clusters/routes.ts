import type { Hono } from "hono";
import { ClusterStatusSchema, FeedbackSeveritySchema } from "@openfeedback/mcp-schema";
import { z } from "zod";
import type { SliceDeps } from "../shared/context.js";

const PatchClusterBodySchema = z.object({
  status: ClusterStatusSchema,
  prOrCommitUrl: z.string().url().optional(),
  notes: z.string().max(2000).optional(),
});

export function registerTriageClustersSlice(app: Hono, deps: SliceDeps): void {
  const { storage, events, checkAdminAuth, getSessionUser } = deps;

  app.get("/v1/clusters", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const statusParam = c.req.query("status");
    const severityParam = c.req.query("severity");
    const projectId = c.req.query("projectId") || undefined;
    const wantsCompliance = c.req.query("includeCompliance") === "true";
    const user = await getSessionUser(c);
    const includeCompliance = wantsCompliance && (user ? user.complianceClearance : true);
    const rawSince = Number(c.req.query("sinceDays") ?? 30);
    const rawLimit = Number(c.req.query("limit") ?? 50);

    const status = statusParam ? ClusterStatusSchema.safeParse(statusParam) : null;
    if (status && !status.success) {
      return c.json({ error: "Invalid status filter" }, 400);
    }
    const severity = severityParam ? FeedbackSeveritySchema.safeParse(severityParam) : null;
    if (severity && !severity.success) {
      return c.json({ error: "Invalid severity filter" }, 400);
    }

    const clusters = await storage.listClusters({
      projectId,
      status: status?.success ? status.data : undefined,
      severity: severity?.success ? severity.data : undefined,
      includeCompliance,
      sinceDays: Number.isFinite(rawSince) ? Math.max(1, Math.min(365, Math.floor(rawSince))) : 30,
      limit: Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.floor(rawLimit))) : 50,
    });
    return c.json({ count: clusters.length, clusters }, 200);
  });

  app.get("/v1/clusters/:id", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const id = c.req.param("id");
    const wantsCompliance = c.req.query("includeCompliance") === "true";
    const user = await getSessionUser(c);
    const includeCompliance = wantsCompliance && (user ? user.complianceClearance : true);
    const cluster = await storage.getCluster(id, undefined, includeCompliance);
    if (!cluster) return c.json({ error: "Cluster not found" }, 404);
    const items = await storage.getClusterItems(id, 50);

    // OWASP MCP06 data-channel separation
    const trustedTelemetry = items.map((item) => ({
      feedbackId: item.id,
      createdAt: item.createdAt,
      channel: item.channel,
      severity: item.severity,
      routeOrFeature: item.routeOrFeature,
      domAnchor: item.domAnchor,
      consoleErrors: item.consoleErrors,
      networkTraces: item.networkTraces,
      breadcrumbs: item.breadcrumbs,
      piiRedactedCount: item.piiRedactedCount,
      injectionRiskScore: item.injectionRiskScore ?? 0,
      quarantined: Boolean(item.quarantined),
    }));

    const untrustedUserReports = items.map((item) => ({
      feedbackId: item.id,
      createdAt: item.createdAt,
      channel: item.channel,
      quarantined: Boolean(item.quarantined),
      summary: item.sanitizedSummary,
    }));

    return c.json({ cluster, trustedTelemetry, untrustedUserReports }, 200);
  });

  app.patch("/v1/clusters/:id", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const id = c.req.param("id");
    try {
      const parsed = PatchClusterBodySchema.parse(await c.req.json());
      const updated = await storage.updateClusterStatus(
        id,
        parsed.status,
        parsed.prOrCommitUrl,
        parsed.notes
      );
      if (!updated) return c.json({ error: "Cluster not found" }, 404);

      if (updated.status === "resolved") {
        await events.emit({
          type: "ClusterResolved",
          occurredAt: new Date().toISOString(),
          payload: {
            tenantId: updated.tenantId,
            projectId: updated.projectId,
            clusterId: updated.id,
            status: updated.status,
            prOrCommitUrl: updated.prOrCommitUrl,
          },
        });
      }

      return c.json({ updated: true, cluster: updated }, 200);
    } catch (e) {
      return c.json(
        {
          error: "Invalid cluster update payload",
          details: e instanceof Error ? e.message : String(e),
        },
        400
      );
    }
  });
}
