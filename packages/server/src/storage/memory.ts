import type {
  ClusterStatus,
  FeedbackSeverity,
  FrictionCluster,
  OnboardingChallengeRecord,
  ProjectRecord,
  StoredFeedbackItem,
  SubmitFeedbackInput,
  TenantRecord,
} from "@openfeedback/mcp-schema";
import { sanitizeUrlPath, scrubPii } from "../privacy/pii-scrubber.js";
import { scanPromptInjection } from "../security/prompt-firewall.js";
import type { ListClustersFilter, StorageAdapter, TenantScope } from "./types.js";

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

export class MemoryStorageAdapter implements StorageAdapter {
  private clusters = new Map<string, FrictionCluster>();
  private fingerprintIndex = new Map<string, string>();
  private items: StoredFeedbackItem[] = [];
  private tenants = new Map<string, TenantRecord>();
  private projects = new Map<string, ProjectRecord>();
  private widgetKeyIndex = new Map<string, string>();
  private challenges = new Map<string, OnboardingChallengeRecord>();

  private pruneExpired(): void {
    const now = Date.now();
    this.items = this.items.filter((item) => Date.parse(item.expiresAt) > now);
  }

  async ingestFeedback(
    input: SubmitFeedbackInput,
    retentionDays: number,
    scope: TenantScope = DEFAULT_SCOPE
  ) {
    this.pruneExpired();

    const scrubbedSummary = scrubPii(input.summary);
    const firewall = scanPromptInjection(scrubbedSummary.text);
    const safeSummary = firewall.safeText;
    const routeOrFeature =
      input.routeOrFeature ||
      sanitizeUrlPath(input.domAnchor?.urlPath) ||
      "general";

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

    let clusterId = this.fingerprintIndex.get(fingerprint);
    let cluster: FrictionCluster;

    if (clusterId && this.clusters.has(clusterId)) {
      const existing = this.clusters.get(clusterId)!;
      const upgradedSeverity =
        SEVERITY_RANK[input.severity] > SEVERITY_RANK[existing.severity]
          ? input.severity
          : existing.severity;

      const channels = existing.channels.includes(input.channel)
        ? existing.channels
        : [...existing.channels, input.channel];

      cluster = {
        ...existing,
        severity: upgradedSeverity,
        reportCount: existing.reportCount + 1,
        channels,
        optInCount: existing.optInCount + (input.optInFollowup ? 1 : 0),
        lastSeenAt: nowIso,
      };
      this.clusters.set(clusterId, cluster);
    } else {
      clusterId = makeId("clu");
      cluster = {
        id: clusterId,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        fingerprint,
        title: `[${input.category}] ${routeOrFeature}: ${safeSummary.slice(0, 72)}`,
        routeOrFeature,
        category: input.category,
        severity: input.severity,
        status: "open",
        reportCount: 1,
        channels: [input.channel],
        optInCount: input.optInFollowup ? 1 : 0,
        firstSeenAt: nowIso,
        lastSeenAt: nowIso,
      };
      this.clusters.set(clusterId, cluster);
      this.fingerprintIndex.set(fingerprint, clusterId);
    }

    const item: StoredFeedbackItem = {
      id: makeId("fb"),
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      clusterId,
      createdAt: nowIso,
      expiresAt,
      sanitizedSummary: safeSummary,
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
      injectionRiskScore: firewall.riskScore,
      quarantined: firewall.quarantined,
      matchedSecurityRules: firewall.matchedRules,
    };

    this.items.push(item);
    return { item, cluster };
  }

  async listClusters(filter: ListClustersFilter): Promise<FrictionCluster[]> {
    this.pruneExpired();
    const cutoff = Date.now() - filter.sinceDays * 24 * 60 * 60 * 1000;
    const scope = filter.scope;

    return Array.from(this.clusters.values())
      .filter((c) => (!scope ? true : c.tenantId === scope.tenantId && c.projectId === scope.projectId))
      .filter((c) => Date.parse(c.lastSeenAt) >= cutoff)
      .filter((c) => (!filter.status ? true : c.status === filter.status))
      .filter((c) => (!filter.severity ? true : c.severity === filter.severity))
      .sort((a, b) => {
        const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
        return sevDiff !== 0 ? sevDiff : b.reportCount - a.reportCount;
      })
      .slice(0, filter.limit);
  }

  async getCluster(clusterId: string, scope?: TenantScope): Promise<FrictionCluster | null> {
    this.pruneExpired();
    const c = this.clusters.get(clusterId);
    if (!c) return null;
    if (scope && (c.tenantId !== scope.tenantId || c.projectId !== scope.projectId)) {
      return null;
    }
    return c;
  }

  async getClusterItems(
    clusterId: string,
    limit: number,
    scope?: TenantScope
  ): Promise<StoredFeedbackItem[]> {
    this.pruneExpired();
    return this.items
      .filter((i) => i.clusterId === clusterId)
      .filter((i) => (!scope ? true : i.tenantId === scope.tenantId && i.projectId === scope.projectId))
      .slice(-limit)
      .reverse();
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

    const updated: FrictionCluster = {
      ...existing,
      status,
      prOrCommitUrl: prOrCommitUrl ?? existing.prOrCommitUrl,
      notes: notes ?? existing.notes,
    };
    this.clusters.set(clusterId, updated);
    return updated;
  }

  // Multi-tenant & Onboarding persistence
  async createOnboardingChallenge(challenge: OnboardingChallengeRecord): Promise<void> {
    this.challenges.set(challenge.id, challenge);
  }

  async getOnboardingChallenge(challengeId: string): Promise<OnboardingChallengeRecord | null> {
    return this.challenges.get(challengeId) ?? null;
  }

  async findOnboardingChallengeByMagicHash(
    magicTokenHash: string
  ): Promise<OnboardingChallengeRecord | null> {
    for (const c of this.challenges.values()) {
      if (c.magicTokenHash === magicTokenHash) return c;
    }
    return null;
  }

  async updateOnboardingChallenge(challenge: OnboardingChallengeRecord): Promise<void> {
    this.challenges.set(challenge.id, challenge);
  }

  async countRecentChallengesForEmail(email: string, windowMs: number): Promise<number> {
    const norm = email.toLowerCase().trim();
    const cutoff = Date.now() - windowMs;
    let count = 0;
    for (const c of this.challenges.values()) {
      if (c.email.toLowerCase().trim() === norm && Date.parse(c.createdAt) >= cutoff) {
        count += 1;
      }
    }
    return count;
  }

  async createTenantAndProject(params: {
    email: string;
    orgName: string;
    projectName: string;
    siteOrigin: string;
    retentionDays: number;
  }): Promise<{ tenant: TenantRecord; project: ProjectRecord }> {
    const nowIso = new Date().toISOString();
    const tenant: TenantRecord = {
      id: makeId("ten"),
      slug: `${slugify(params.orgName)}-${Math.random().toString(36).slice(2, 6)}`,
      name: params.orgName,
      plan: "free",
      retentionDays: params.retentionDays,
      createdAt: nowIso,
    };
    const publicWidgetKey = `of_pub_${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 10)}`;
    const project: ProjectRecord = {
      id: makeId("prj"),
      tenantId: tenant.id,
      name: params.projectName,
      allowedOrigins: [params.siteOrigin],
      publicWidgetKey,
      createdAt: nowIso,
    };
    this.tenants.set(tenant.id, tenant);
    this.projects.set(project.id, project);
    this.widgetKeyIndex.set(publicWidgetKey, project.id);
    return { tenant, project };
  }

  async getProjectById(projectId: string): Promise<ProjectRecord | null> {
    return this.projects.get(projectId) ?? null;
  }

  async getProjectByWidgetKey(publicWidgetKey: string): Promise<ProjectRecord | null> {
    const pid = this.widgetKeyIndex.get(publicWidgetKey);
    return pid ? this.projects.get(pid) ?? null : null;
  }

  async countFeedbackForProject(projectId: string): Promise<number> {
    this.pruneExpired();
    return this.items.filter((i) => i.projectId === projectId).length;
  }
}
