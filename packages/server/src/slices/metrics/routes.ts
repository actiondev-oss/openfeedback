import type { Hono } from "hono";
import type { SliceDeps } from "../shared/context.js";

/**
 * Pure CQRS Read-Model slice for Dashboard KPIs and daily timeseries (RFC-0006).
 */
export function registerMetricsSlice(app: Hono, deps: SliceDeps): void {
  const { storage, checkAdminAuth } = deps;

  app.get("/v1/metrics/overview", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const projectId = c.req.query("projectId") || undefined;
    const overview = await storage.getMetricsOverview(projectId);
    return c.json(overview, 200);
  });

  app.get("/v1/metrics/timeseries", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const rawDays = Number(c.req.query("days") ?? 30);
    const days = Number.isFinite(rawDays) ? Math.max(1, Math.min(90, Math.floor(rawDays))) : 30;
    const projectId = c.req.query("projectId") || undefined;
    const points = await storage.getMetricsTimeseries(days, projectId);
    return c.json({ days, projectId: projectId ?? null, points }, 200);
  });
}
