import type { Hono } from "hono";
import { z } from "zod";
import { submitIndexNow } from "../../discovery/index.js";
import type { SliceDeps } from "../shared/context.js";

const CreateProjectBodySchema = z.object({
  name: z.string().min(1).max(120),
  allowedOrigins: z.array(z.string().min(1).max(255)).min(1).max(50),
});

const PatchProjectBodySchema = z.object({
  name: z.string().min(1).max(120).optional(),
  allowedOrigins: z.array(z.string().min(1).max(255)).max(50).optional(),
  publicSlug: z.string().min(2).max(64).nullable().optional(),
  publicDiscoveryEnabled: z.boolean().optional(),
  publicIntakeMcpEnabled: z.boolean().optional(),
  publicDescription: z.string().max(600).nullable().optional(),
  websiteUrl: z.string().url().max(300).nullable().optional(),
  indexNowEnabled: z.boolean().optional(),
});

export function registerProjectsSlice(app: Hono, deps: SliceDeps): void {
  const { storage, events, publicBaseUrl, fetchFn, checkAdminAuth, getSessionUser } = deps;

  app.get("/v1/projects", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const projects = await storage.listProjects();
    return c.json({ count: projects.length, projects }, 200);
  });

  app.post("/v1/projects", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    try {
      const parsed = CreateProjectBodySchema.parse(await c.req.json());
      const user = await getSessionUser(c);
      const existingProjects = await storage.listProjects();
      const tenantId = user?.tenantId ?? existingProjects[0]?.tenantId ?? "ten_default";
      const project = await storage.createProject({
        tenantId,
        name: parsed.name,
        allowedOrigins: parsed.allowedOrigins,
      });

      await events.emit({
        type: "ProjectCreated",
        occurredAt: project.createdAt,
        payload: {
          tenantId: project.tenantId,
          projectId: project.id,
          name: project.name,
        },
      });

      return c.json({ created: true, project }, 201);
    } catch (e) {
      return c.json(
        { error: "Invalid project payload", details: e instanceof Error ? e.message : String(e) },
        400
      );
    }
  });

  app.patch("/v1/projects/:id", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const id = c.req.param("id");
    try {
      const parsed = PatchProjectBodySchema.parse(await c.req.json());
      const updated = await storage.updateProject(id, parsed);
      if (!updated) return c.json({ error: "Project not found" }, 404);
      return c.json({ updated: true, project: updated }, 200);
    } catch (e) {
      return c.json(
        {
          error: "Invalid project update payload",
          details: e instanceof Error ? e.message : String(e),
        },
        400
      );
    }
  });

  app.post("/v1/projects/:id/indexnow/ping", async (c) => {
    const denied = await checkAdminAuth(c);
    if (denied) return denied;
    const id = c.req.param("id");
    const project = await storage.getProjectById(id);
    if (!project) return c.json({ error: "Project not found" }, 404);

    // 6-hour anti-spam cooldown unless explicitly forced
    const force = c.req.query("force") === "true";
    if (!force && project.indexNowLastSubmittedAt) {
      const elapsedMs = Date.now() - Date.parse(project.indexNowLastSubmittedAt);
      const cooldownMs = 6 * 60 * 60 * 1000;
      if (elapsedMs >= 0 && elapsedMs < cooldownMs) {
        return c.json(
          {
            submitted: false,
            cooldownActive: true,
            retryAfterSeconds: Math.ceil((cooldownMs - elapsedMs) / 1000),
            lastSubmittedAt: project.indexNowLastSubmittedAt,
          },
          429
        );
      }
    }

    const result = await submitIndexNow({
      publicBaseUrl,
      project,
      fetchFn,
    });
    if (result.submitted) {
      await storage.markIndexNowSubmitted(project.id, new Date().toISOString());
    }
    return c.json(result, result.submitted ? 200 : 400);
  });
}
