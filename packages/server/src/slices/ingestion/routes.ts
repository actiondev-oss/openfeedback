import type { Hono } from "hono";
import {
  CheckFeedbackStatusInputSchema,
  SubmitFeedbackInputSchema,
} from "@openfeedback/mcp-schema";
import type { TenantScope } from "../../storage/types.js";
import type { SliceDeps } from "../shared/context.js";

export function registerIngestionSlice(app: Hono, deps: SliceDeps): void {
  const { storage, events, retentionDays } = deps;

  // Multi-Tenant REST Ingestion Endpoint (for Web Component Widget)
  app.post("/v1/feedback", async (c) => {
    try {
      let scope: TenantScope | undefined;
      const widgetKey = c.req.header("X-OpenFeedback-Key");
      if (widgetKey) {
        const project = await storage.getProjectByWidgetKey(widgetKey);
        if (!project) {
          return c.json({ error: "Unknown X-OpenFeedback-Key" }, 401);
        }
        scope = { tenantId: project.tenantId, projectId: project.id };
      }

      const body = await c.req.json();
      const parsed = SubmitFeedbackInputSchema.parse({
        ...body,
        channel: body?.channel ?? "web_widget",
        identityMode: body?.identityMode ?? "anonymous",
      });
      const { item, cluster, protocolCode, claimSecret } = await storage.ingestFeedback(
        parsed,
        retentionDays,
        scope
      );

      // EDD: emit domain events without coupling ingestion to downstream workers
      await events.emit({
        type: "FeedbackIngested",
        occurredAt: item.createdAt,
        payload: {
          tenantId: item.tenantId,
          projectId: item.projectId,
          feedbackId: item.id,
          clusterId: cluster.id,
          channel: item.channel,
          category: item.category,
          severity: item.severity,
          identityMode: item.identityMode ?? "anonymous",
          sensitivity: item.sensitivity ?? "standard",
          piiRedactedCount: item.piiRedactedCount,
          quarantined: Boolean(item.quarantined),
        },
      });

      if (item.sensitivity === "restricted_compliance") {
        await events.emit({
          type: "ComplianceReportDetected",
          occurredAt: item.createdAt,
          payload: {
            tenantId: item.tenantId,
            projectId: item.projectId,
            feedbackId: item.id,
            clusterId: cluster.id,
            identityMode: item.identityMode ?? "anonymous",
          },
        });
      }

      return c.json(
        {
          accepted: true,
          tenantId: item.tenantId,
          projectId: item.projectId,
          feedbackId: item.id,
          clusterId: cluster.id,
          identityMode: item.identityMode,
          sensitivity: item.sensitivity,
          piiRedactedCount: item.piiRedactedCount,
          expiresAt: item.expiresAt,
          ...(protocolCode ? { protocolCode, claimSecret } : {}),
        },
        201
      );
    } catch (e) {
      return c.json(
        {
          error: "Invalid feedback payload",
          details: e instanceof Error ? e.message : String(e),
        },
        400
      );
    }
  });

  // Public Blind Protocol Status Check (RFC-0002)
  app.post("/v1/feedback/status", async (c) => {
    try {
      const parsed = CheckFeedbackStatusInputSchema.parse(await c.req.json());
      const res = await storage.checkFeedbackStatus(parsed.protocolCode, parsed.claimSecret);
      return c.json(res, res.found ? 200 : 404);
    } catch (e) {
      return c.json(
        {
          error: "Invalid status query",
          details: e instanceof Error ? e.message : String(e),
        },
        400
      );
    }
  });
}
