import { and, desc, eq, gte, sql } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import {
  feedbackItems,
  frictionClusters,
  onboardingChallenges,
  projects,
  tenantMemberships,
  tenants,
  users,
} from "@openfeedback/db";
import type {
  ClusterStatus,
  FeedbackCategory,
  FeedbackChannel,
  FeedbackSeverity,
  FrictionCluster,
  OnboardingChallengeRecord,
  ProjectRecord,
  StoredFeedbackItem,
  SubmitFeedbackInput,
  TenantRecord,
} from "@openfeedback/mcp-schema";
import type {
  HumanActivationRecord,
  HumanSessionRecord,
  HumanUserRecord,
} from "../auth/human-auth.js";
import { sanitizeUrlPath, scrubPii } from "../privacy/pii-scrubber.js";
import { classifySensitivity } from "../security/sensitivity-classifier.js";
import type {
  BlindProtocolStatusResult,
  ListClustersFilter,
  MetricsOverview,
  MetricsTimeseriesPoint,
  ProjectSummary,
  ProjectUpdatePatch,
  StorageAdapter,
  TenantScope,
} from "./types.js";

export type D1DatabaseLike = Parameters<typeof drizzle>[0];

const DEFAULT_SCOPE: TenantScope = {
  tenantId: "ten_default",
  projectId: "prj_default",
};

const SEVERITY_RANK: Record<FeedbackSeverity, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "org"
  );
}

function buildFingerprint(
  scope: TenantScope,
  routeOrFeature: string,
  category: string,
  selector?: string
): string {
  const normRoute = routeOrFeature.toLowerCase().trim().replace(/\/+$/, "") || "/";
  const normSel = (selector ?? "").toLowerCase().trim().slice(0, 80);
  return `${scope.tenantId}::${scope.projectId}::${category}::${normRoute}::${normSel}`;
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class D1DrizzleStorageAdapter implements StorageAdapter {
  private readonly db: DrizzleD1Database;

  constructor(d1: D1DatabaseLike) {
    this.db = drizzle(d1);
  }

  private async ensureDefaultScopeExists(scope: TenantScope): Promise<void> {
    if (scope.tenantId !== DEFAULT_SCOPE.tenantId) return;
    const now = new Date().toISOString();
    await this.db
      .insert(tenants)
      .values({
        id: DEFAULT_SCOPE.tenantId,
        slug: "default",
        name: "Default Tenant",
        plan: "free",
        retentionDays: 60,
        createdAt: now,
      })
      .onConflictDoNothing();
    await this.db
      .insert(projects)
      .values({
        id: DEFAULT_SCOPE.projectId,
        tenantId: DEFAULT_SCOPE.tenantId,
        name: "Default Project",
        allowedOriginsJson: '["*"]',
        publicWidgetKey: "of_pub_default",
        createdAt: now,
      })
      .onConflictDoNothing();
  }

  async ingestFeedback(
    input: SubmitFeedbackInput,
    retentionDays: number,
    scope: TenantScope = DEFAULT_SCOPE
  ): Promise<{ item: StoredFeedbackItem; cluster: FrictionCluster }> {
    await this.ensureDefaultScopeExists(scope);

    const scrubbedSummary = scrubPii(input.summary);
    const routeOrFeature =
      input.routeOrFeature || sanitizeUrlPath(input.domAnchor?.urlPath) || "general";

    const domAnchor = input.domAnchor
      ? {
          ...input.domAnchor,
          urlPath: sanitizeUrlPath(input.domAnchor.urlPath),
          textExcerpt: input.domAnchor.textExcerpt
            ? scrubPii(input.domAnchor.textExcerpt).text
            : undefined,
        }
      : undefined;

    const consoleErrors = input.consoleErrors?.map((err) => ({
      ...err,
      message: scrubPii(err.message).text,
    }));

    const networkTraces = input.networkTraces?.map((trace) => ({
      ...trace,
      urlPath: sanitizeUrlPath(trace.urlPath) ?? "/",
    }));

    const breadcrumbs = input.breadcrumbs?.map((crumb) => ({
      ...crumb,
      route: sanitizeUrlPath(crumb.route),
    }));

    const fingerprint = buildFingerprint(
      scope,
      routeOrFeature,
      input.category,
      domAnchor?.cssSelector
    );

    const nowIso = new Date().toISOString();
    const expiresAt = new Date(
      Date.now() + retentionDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const existingRows = await this.db
      .select()
      .from(frictionClusters)
      .where(
        and(
          eq(frictionClusters.tenantId, scope.tenantId),
          eq(frictionClusters.projectId, scope.projectId),
          eq(frictionClusters.fingerprint, fingerprint)
        )
      )
      .limit(1);

    let cluster: FrictionCluster;

    if (existingRows.length > 0) {
      const existing = existingRows[0];
      const existingSev = existing.severity as FeedbackSeverity;
      const upgradedSev =
        SEVERITY_RANK[input.severity] > SEVERITY_RANK[existingSev]
          ? input.severity
          : existingSev;
      const existingChannels = parseJson<FeedbackChannel[]>(existing.channelsJson, []);
      const channels = existingChannels.includes(input.channel)
        ? existingChannels
        : [...existingChannels, input.channel];
      const nextReportCount = existing.reportCount + 1;
      const nextOptInCount = existing.optInCount + (input.optInFollowup ? 1 : 0);

      await this.db
        .update(frictionClusters)
        .set({
          severity: upgradedSev,
          reportCount: nextReportCount,
          channelsJson: JSON.stringify(channels),
          optInCount: nextOptInCount,
          lastSeenAt: nowIso,
        })
        .where(eq(frictionClusters.id, existing.id));

      cluster = {
        id: existing.id,
        tenantId: existing.tenantId,
        projectId: existing.projectId,
        fingerprint: existing.fingerprint,
        title: existing.title,
        routeOrFeature: existing.routeOrFeature,
        category: existing.category as FeedbackCategory,
        severity: upgradedSev,
        sensitivity: classifySensitivity(scrubbedSummary.text, input.sensitivity).sensitivity,
        status: existing.status as ClusterStatus,
        reportCount: nextReportCount,
        channels,
        optInCount: nextOptInCount,
        firstSeenAt: existing.firstSeenAt,
        lastSeenAt: nowIso,
        prOrCommitUrl: existing.prOrCommitUrl ?? undefined,
        notes: existing.notes ?? undefined,
      };
    } else {
      const clusterId = makeId("clu");
      const title = `[${input.category}] ${routeOrFeature}: ${scrubbedSummary.text.slice(0, 72)}`;
      const channels: FeedbackChannel[] = [input.channel];
      const optInCount = input.optInFollowup ? 1 : 0;

      await this.db.insert(frictionClusters).values({
        id: clusterId,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        fingerprint,
        title,
        routeOrFeature,
        category: input.category,
        severity: input.severity,
        status: "open",
        reportCount: 1,
        channelsJson: JSON.stringify(channels),
        optInCount,
        firstSeenAt: nowIso,
        lastSeenAt: nowIso,
      });

      cluster = {
        id: clusterId,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        fingerprint,
        title,
        routeOrFeature,
        category: input.category,
        severity: input.severity,
        sensitivity: classifySensitivity(scrubbedSummary.text, input.sensitivity).sensitivity,
        status: "open",
        reportCount: 1,
        channels,
        optInCount,
        firstSeenAt: nowIso,
        lastSeenAt: nowIso,
      };
    }

    const itemId = makeId("fb");
    const domPayload = domAnchor || networkTraces || breadcrumbs
      ? JSON.stringify({ domAnchor, networkTraces, breadcrumbs })
      : null;

    await this.db.insert(feedbackItems).values({
      id: itemId,
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      clusterId: cluster.id,
      sanitizedSummary: scrubbedSummary.text,
      category: input.category,
      severity: input.severity,
      channel: input.channel,
      routeOrFeature,
      domAnchorJson: domPayload,
      consoleErrorsJson: consoleErrors ? JSON.stringify(consoleErrors) : null,
      userRefHash: input.userRefHash ?? null,
      optInFollowup: input.optInFollowup,
      followupChannel: input.followupChannel,
      piiRedactedCount: scrubbedSummary.redactedCount,
      createdAt: nowIso,
      expiresAt,
    });

    const item: StoredFeedbackItem = {
      id: itemId,
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      clusterId: cluster.id,
      createdAt: nowIso,
      expiresAt,
      sanitizedSummary: scrubbedSummary.text,
      category: input.category,
      severity: input.severity,
      channel: input.channel,
      routeOrFeature,
      domAnchor,
      consoleErrors,
      networkTraces,
      breadcrumbs,
      userRefHash: input.userRefHash,
      optInFollowup: input.optInFollowup,
      followupChannel: input.followupChannel,
      piiRedactedCount: scrubbedSummary.redactedCount,
      identityMode: input.identityMode ?? "anonymous",
      sensitivity: classifySensitivity(scrubbedSummary.text, input.sensitivity).sensitivity,
    };

    return { item, cluster };
  }

  async listClusters(filter: ListClustersFilter): Promise<FrictionCluster[]> {
    const cutoffIso = new Date(
      Date.now() - filter.sinceDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const conditions = [gte(frictionClusters.lastSeenAt, cutoffIso)];
    if (filter.scope) {
      conditions.push(eq(frictionClusters.tenantId, filter.scope.tenantId));
      conditions.push(eq(frictionClusters.projectId, filter.scope.projectId));
    } else if (filter.projectId) {
      conditions.push(eq(frictionClusters.projectId, filter.projectId));
    }
    if (filter.status) conditions.push(eq(frictionClusters.status, filter.status));
    if (filter.severity) conditions.push(eq(frictionClusters.severity, filter.severity));

    const rows = await this.db
      .select()
      .from(frictionClusters)
      .where(and(...conditions))
      .orderBy(desc(frictionClusters.reportCount))
      .limit(filter.limit);

    return rows
      .map((r) => ({
        id: r.id,
        tenantId: r.tenantId,
        projectId: r.projectId,
        fingerprint: r.fingerprint,
        title: r.title,
        routeOrFeature: r.routeOrFeature,
        category: r.category as FeedbackCategory,
        severity: r.severity as FeedbackSeverity,
        sensitivity: "standard" as const,
        status: r.status as ClusterStatus,
        reportCount: r.reportCount,
        channels: parseJson<FeedbackChannel[]>(r.channelsJson, []),
        optInCount: r.optInCount,
        firstSeenAt: r.firstSeenAt,
        lastSeenAt: r.lastSeenAt,
        prOrCommitUrl: r.prOrCommitUrl ?? undefined,
        notes: r.notes ?? undefined,
      }))
      .sort((a, b) => {
        const diff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
        return diff !== 0 ? diff : b.reportCount - a.reportCount;
      });
  }

  async getCluster(
    clusterId: string,
    scope?: TenantScope,
    _includeCompliance = false
  ): Promise<FrictionCluster | null> {
    const conditions = [eq(frictionClusters.id, clusterId)];
    if (scope) {
      conditions.push(eq(frictionClusters.tenantId, scope.tenantId));
      conditions.push(eq(frictionClusters.projectId, scope.projectId));
    }
    const rows = await this.db
      .select()
      .from(frictionClusters)
      .where(and(...conditions))
      .limit(1);
    const r = rows[0];
    if (!r) return null;

    return {
      id: r.id,
      tenantId: r.tenantId,
      projectId: r.projectId,
      fingerprint: r.fingerprint,
      title: r.title,
      routeOrFeature: r.routeOrFeature,
      category: r.category as FeedbackCategory,
      severity: r.severity as FeedbackSeverity,
      sensitivity: "standard" as const,
      status: r.status as ClusterStatus,
      reportCount: r.reportCount,
      channels: parseJson<FeedbackChannel[]>(r.channelsJson, []),
      optInCount: r.optInCount,
      firstSeenAt: r.firstSeenAt,
      lastSeenAt: r.lastSeenAt,
      prOrCommitUrl: r.prOrCommitUrl ?? undefined,
      notes: r.notes ?? undefined,
    };
  }

  async getClusterItems(
    clusterId: string,
    limit: number,
    scope?: TenantScope
  ): Promise<StoredFeedbackItem[]> {
    const nowIso = new Date().toISOString();
    const conditions = [
      eq(feedbackItems.clusterId, clusterId),
      gte(feedbackItems.expiresAt, nowIso),
    ];
    if (scope) {
      conditions.push(eq(feedbackItems.tenantId, scope.tenantId));
      conditions.push(eq(feedbackItems.projectId, scope.projectId));
    }

    const rows = await this.db
      .select()
      .from(feedbackItems)
      .where(and(...conditions))
      .orderBy(desc(feedbackItems.createdAt))
      .limit(limit);

    return rows.map((r) => {
      const forensic = parseJson<{
        domAnchor?: StoredFeedbackItem["domAnchor"];
        networkTraces?: StoredFeedbackItem["networkTraces"];
        breadcrumbs?: StoredFeedbackItem["breadcrumbs"];
      }>(r.domAnchorJson, {});
      return {
        id: r.id,
        tenantId: r.tenantId,
        projectId: r.projectId,
        clusterId: r.clusterId,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        sanitizedSummary: r.sanitizedSummary,
        category: r.category as FeedbackCategory,
        severity: r.severity as FeedbackSeverity,
        channel: r.channel as FeedbackChannel,
        routeOrFeature: r.routeOrFeature,
        domAnchor: forensic.domAnchor,
        networkTraces: forensic.networkTraces,
        breadcrumbs: forensic.breadcrumbs,
        consoleErrors: parseJson<StoredFeedbackItem["consoleErrors"]>(r.consoleErrorsJson, undefined),
        userRefHash: r.userRefHash ?? undefined,
        optInFollowup: r.optInFollowup,
        followupChannel: r.followupChannel as "whatsapp" | "email" | "none",
        piiRedactedCount: r.piiRedactedCount,
        identityMode: "anonymous" as const,
        sensitivity: "standard" as const,
      };
    });
  }

  async updateClusterStatus(
    clusterId: string,
    status: ClusterStatus,
    prOrCommitUrl?: string,
    notes?: string,
    scope?: TenantScope
  ): Promise<FrictionCluster | null> {
    const existing = await this.getCluster(clusterId, scope);
    if (!existing) return null;

    await this.db
      .update(frictionClusters)
      .set({
        status,
        prOrCommitUrl: prOrCommitUrl ?? existing.prOrCommitUrl ?? null,
        notes: notes ?? existing.notes ?? null,
      })
      .where(eq(frictionClusters.id, clusterId));

    return {
      ...existing,
      status,
      prOrCommitUrl: prOrCommitUrl ?? existing.prOrCommitUrl,
      notes: notes ?? existing.notes,
    };
  }

  async createOnboardingChallenge(challenge: OnboardingChallengeRecord): Promise<void> {
    await this.db.insert(onboardingChallenges).values({
      id: challenge.id,
      email: challenge.email,
      orgName: challenge.orgName,
      projectName: challenge.projectName,
      siteOrigin: challenge.siteOrigin,
      locale: challenge.locale,
      codeHash: challenge.codeHash,
      magicTokenHash: challenge.magicTokenHash,
      attempts: challenge.attempts,
      expiresAt: challenge.expiresAt,
      consumedAt: challenge.consumedAt ?? null,
      createdTenantId: challenge.createdTenantId ?? null,
      createdProjectId: challenge.createdProjectId ?? null,
      createdAt: challenge.createdAt,
    });
  }

  async getOnboardingChallenge(challengeId: string): Promise<OnboardingChallengeRecord | null> {
    const rows = await this.db
      .select()
      .from(onboardingChallenges)
      .where(eq(onboardingChallenges.id, challengeId))
      .limit(1);
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      email: r.email,
      orgName: r.orgName,
      projectName: r.projectName,
      siteOrigin: r.siteOrigin,
      locale: r.locale,
      codeHash: r.codeHash,
      magicTokenHash: r.magicTokenHash,
      attempts: r.attempts,
      expiresAt: r.expiresAt,
      consumedAt: r.consumedAt ?? undefined,
      createdTenantId: r.createdTenantId ?? undefined,
      createdProjectId: r.createdProjectId ?? undefined,
      createdAt: r.createdAt,
    };
  }

  async findOnboardingChallengeByMagicHash(
    magicTokenHash: string
  ): Promise<OnboardingChallengeRecord | null> {
    const rows = await this.db
      .select()
      .from(onboardingChallenges)
      .where(eq(onboardingChallenges.magicTokenHash, magicTokenHash))
      .limit(1);
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      email: r.email,
      orgName: r.orgName,
      projectName: r.projectName,
      siteOrigin: r.siteOrigin,
      locale: r.locale,
      codeHash: r.codeHash,
      magicTokenHash: r.magicTokenHash,
      attempts: r.attempts,
      expiresAt: r.expiresAt,
      consumedAt: r.consumedAt ?? undefined,
      createdTenantId: r.createdTenantId ?? undefined,
      createdProjectId: r.createdProjectId ?? undefined,
      createdAt: r.createdAt,
    };
  }

  async updateOnboardingChallenge(challenge: OnboardingChallengeRecord): Promise<void> {
    await this.db
      .update(onboardingChallenges)
      .set({
        attempts: challenge.attempts,
        consumedAt: challenge.consumedAt ?? null,
        createdTenantId: challenge.createdTenantId ?? null,
        createdProjectId: challenge.createdProjectId ?? null,
      })
      .where(eq(onboardingChallenges.id, challenge.id));
  }

  async countRecentChallengesForEmail(email: string, windowMs: number): Promise<number> {
    const cutoffIso = new Date(Date.now() - windowMs).toISOString();
    const rows = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(onboardingChallenges)
      .where(
        and(
          eq(onboardingChallenges.email, email.toLowerCase().trim()),
          gte(onboardingChallenges.createdAt, cutoffIso)
        )
      );
    return Number(rows[0]?.count ?? 0);
  }

  async createTenantAndProject(params: {
    email: string;
    orgName: string;
    projectName: string;
    siteOrigin: string;
    retentionDays: number;
  }): Promise<{ tenant: TenantRecord; project: ProjectRecord }> {
    const nowIso = new Date().toISOString();
    const tenantId = makeId("ten");
    const slug = `${slugify(params.orgName)}-${Math.random().toString(36).slice(2, 6)}`;
    const projectId = makeId("prj");
    const publicWidgetKey = `of_pub_${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 10)}`;
    const normEmail = params.email.toLowerCase().trim();

    await this.db.insert(tenants).values({
      id: tenantId,
      slug,
      name: params.orgName,
      plan: "free",
      retentionDays: params.retentionDays,
      createdAt: nowIso,
    });

    const existingUsers = await this.db
      .select()
      .from(users)
      .where(eq(users.email, normEmail))
      .limit(1);
    let userId = existingUsers[0]?.id;
    if (!userId) {
      userId = makeId("usr");
      await this.db.insert(users).values({
        id: userId,
        email: normEmail,
        emailVerifiedAt: nowIso,
        createdAt: nowIso,
      });
    }

    await this.db.insert(tenantMemberships).values({
      id: makeId("mem"),
      tenantId,
      userId,
      role: "owner",
      createdAt: nowIso,
    });

    await this.db.insert(projects).values({
      id: projectId,
      tenantId,
      name: params.projectName,
      allowedOriginsJson: JSON.stringify([params.siteOrigin]),
      publicWidgetKey,
      createdAt: nowIso,
    });

    return {
      tenant: {
        id: tenantId,
        slug,
        name: params.orgName,
        plan: "free",
        retentionDays: params.retentionDays,
        createdAt: nowIso,
      },
      project: {
        id: projectId,
        tenantId,
        name: params.projectName,
        allowedOrigins: [params.siteOrigin],
        publicWidgetKey,
        createdAt: nowIso,
      },
    };
  }

  async getProjectById(projectId: string): Promise<ProjectRecord | null> {
    const rows = await this.db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      tenantId: r.tenantId,
      name: r.name,
      allowedOrigins: parseJson<string[]>(r.allowedOriginsJson, []),
      publicWidgetKey: r.publicWidgetKey,
      createdAt: r.createdAt,
    };
  }

  async getProjectByWidgetKey(publicWidgetKey: string): Promise<ProjectRecord | null> {
    const rows = await this.db
      .select()
      .from(projects)
      .where(eq(projects.publicWidgetKey, publicWidgetKey))
      .limit(1);
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      tenantId: r.tenantId,
      name: r.name,
      allowedOrigins: parseJson<string[]>(r.allowedOriginsJson, []),
      publicWidgetKey: r.publicWidgetKey,
      createdAt: r.createdAt,
    };
  }

  async checkFeedbackStatus(
    _protocolCode: string,
    _claimSecret: string
  ): Promise<BlindProtocolStatusResult> {
    return { found: false };
  }

  async countFeedbackForProject(projectId: string): Promise<number> {
    const nowIso = new Date().toISOString();
    const rows = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(feedbackItems)
      .where(
        and(
          eq(feedbackItems.projectId, projectId),
          gte(feedbackItems.expiresAt, nowIso)
        )
      );
    return Number(rows[0]?.count ?? 0);
  }

  async getMetricsOverview(projectId?: string): Promise<MetricsOverview> {
    const nowIso = new Date().toISOString();
    const itemConditions = [gte(feedbackItems.expiresAt, nowIso)];
    if (projectId) itemConditions.push(eq(feedbackItems.projectId, projectId));
    const itemRows = await this.db
      .select()
      .from(feedbackItems)
      .where(and(...itemConditions));

    const clusterRows = projectId
      ? await this.db
          .select()
          .from(frictionClusters)
          .where(eq(frictionClusters.projectId, projectId))
      : await this.db.select().from(frictionClusters);

    const byChannel: Record<string, number> = {};
    const bySeverity: Record<string, number> = {};
    const byCategory: Record<string, number> = {};
    const byStatus: Record<string, number> = {};

    let piiRedactedTotal = 0;
    let optInCount = 0;

    for (const item of itemRows) {
      byChannel[item.channel] = (byChannel[item.channel] ?? 0) + 1;
      bySeverity[item.severity] = (bySeverity[item.severity] ?? 0) + 1;
      byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
      piiRedactedTotal += Number(item.piiRedactedCount ?? 0);
      if (item.optInFollowup) optInCount += 1;
    }

    let openClusters = 0;
    let inSprintClusters = 0;
    let resolvedClusters = 0;
    let wontFixClusters = 0;

    for (const c of clusterRows) {
      byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
      if (c.status === "open") openClusters += 1;
      else if (c.status === "in_sprint") inSprintClusters += 1;
      else if (c.status === "resolved") resolvedClusters += 1;
      else if (c.status === "wont_fix") wontFixClusters += 1;
    }

    const totalClusters = clusterRows.length;
    const resolutionRate =
      totalClusters > 0 ? Number(((resolvedClusters / totalClusters) * 100).toFixed(1)) : 0;

    return {
      totalFeedback: itemRows.length,
      totalClusters,
      openClusters,
      inSprintClusters,
      resolvedClusters,
      wontFixClusters,
      resolutionRate,
      avgResolutionHours: null,
      piiRedactedTotal,
      quarantinedCount: 0,
      optInCount,
      byChannel,
      bySeverity,
      byCategory,
      byStatus,
    };
  }

  async getMetricsTimeseries(days: number, projectId?: string): Promise<MetricsTimeseriesPoint[]> {
    const safeDays = Math.max(1, Math.min(90, Math.floor(days)));
    const buckets = new Map<string, MetricsTimeseriesPoint>();
    for (let i = safeDays - 1; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      buckets.set(d, { date: d, reports: 0, resolved: 0, piiRedactions: 0, quarantined: 0 });
    }

    const cutoffIso = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000).toISOString();
    const conds = [gte(feedbackItems.createdAt, cutoffIso)];
    if (projectId) conds.push(eq(feedbackItems.projectId, projectId));
    const rows = await this.db
      .select()
      .from(feedbackItems)
      .where(and(...conds));

    for (const r of rows) {
      const b = buckets.get(r.createdAt.slice(0, 10));
      if (!b) continue;
      b.reports += 1;
      b.piiRedactions += Number(r.piiRedactedCount ?? 0);
    }

    return Array.from(buckets.values());
  }

  async listProjects(): Promise<ProjectSummary[]> {
    const rows = await this.db.select().from(projects).orderBy(desc(projects.createdAt));
    const results: ProjectSummary[] = [];
    for (const r of rows) {
      const feedbackCount = await this.countFeedbackForProject(r.id);
      const clRows = await this.db
        .select({ count: sql<number>`count(*)` })
        .from(frictionClusters)
        .where(eq(frictionClusters.projectId, r.id));
      results.push({
        id: r.id,
        tenantId: r.tenantId,
        name: r.name,
        allowedOrigins: parseJson<string[]>(r.allowedOriginsJson, []),
        publicWidgetKey: r.publicWidgetKey,
        createdAt: r.createdAt,
        feedbackCount,
        clusterCount: Number(clRows[0]?.count ?? 0),
      });
    }
    return results;
  }

  async createProject(params: {
    tenantId: string;
    name: string;
    allowedOrigins: string[];
  }): Promise<ProjectRecord> {
    const projectId = makeId("prj");
    const publicWidgetKey = `of_pub_${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 10)}`;
    const nowIso = new Date().toISOString();
    await this.db.insert(projects).values({
      id: projectId,
      tenantId: params.tenantId,
      name: params.name.trim(),
      allowedOriginsJson: JSON.stringify(params.allowedOrigins),
      publicWidgetKey,
      createdAt: nowIso,
    });
    return {
      id: projectId,
      tenantId: params.tenantId,
      name: params.name.trim(),
      allowedOrigins: params.allowedOrigins,
      publicWidgetKey,
      createdAt: nowIso,
    };
  }

  async updateProject(
    projectId: string,
    patch: ProjectUpdatePatch
  ): Promise<ProjectRecord | null> {
    const existing = await this.getProjectById(projectId);
    if (!existing) return null;
    const nextName = patch.name?.trim() || existing.name;
    const nextOrigins = patch.allowedOrigins ?? existing.allowedOrigins;
    await this.db
      .update(projects)
      .set({
        name: nextName,
        allowedOriginsJson: JSON.stringify(nextOrigins),
      })
      .where(eq(projects.id, projectId));
    return {
      ...existing,
      name: nextName,
      allowedOrigins: nextOrigins,
    };
  }

  async getProjectByPublicSlug(_slug: string): Promise<ProjectRecord | null> {
    return null;
  }
  async getProjectByIndexNowKey(_key: string): Promise<ProjectRecord | null> {
    return null;
  }
  async listPublicDiscoveryProjects(): Promise<ProjectRecord[]> {
    return [];
  }
  async markIndexNowSubmitted(_projectId: string, _submittedAtIso: string): Promise<void> {}

  async countUsers(): Promise<number> {
    return 0;
  }
  async createUser(_user: HumanUserRecord): Promise<void> {}
  async getUserByEmail(_email: string): Promise<HumanUserRecord | null> {
    return null;
  }
  async getUserById(_userId: string): Promise<HumanUserRecord | null> {
    return null;
  }
  async createSession(_session: HumanSessionRecord): Promise<void> {}
  async getSessionByTokenHash(_tokenHash: string): Promise<HumanSessionRecord | null> {
    return null;
  }
  async deleteSessionByTokenHash(_tokenHash: string): Promise<void> {}
  async createHumanActivation(_record: HumanActivationRecord): Promise<void> {}
  async getHumanActivationByTokenHash(_tokenHash: string): Promise<HumanActivationRecord | null> {
    return null;
  }
  async consumeHumanActivation(_id: string, _consumedAtIso: string): Promise<void> {}
}
