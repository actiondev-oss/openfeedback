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
import type {
  HumanActivationRecord,
  HumanSessionRecord,
  HumanUserRecord,
} from "../auth/human-auth.js";
import { generateIndexNowKey } from "../discovery/index.js";
import { sanitizeUrlPath, scrubPii } from "../privacy/pii-scrubber.js";
import { scanPromptInjection } from "../security/prompt-firewall.js";
import {
  classifySensitivity,
  generateBlindProtocol,
  maxSensitivity,
  verifyClaimSecretHash,
} from "../security/sensitivity-classifier.js";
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
  private clusterResolvedAt = new Map<string, string>();
  private fingerprintIndex = new Map<string, string>();
  private items: StoredFeedbackItem[] = [];
  private protocolIndex = new Map<string, { itemId: string; claimSecretHash: string }>();
  private tenants = new Map<string, TenantRecord>();
  private projects = new Map<string, ProjectRecord>();
  private widgetKeyIndex = new Map<string, string>();
  private challenges = new Map<string, OnboardingChallengeRecord>();
  private users = new Map<string, HumanUserRecord>();
  private sessions = new Map<string, HumanSessionRecord>();
  private activations = new Map<string, HumanActivationRecord>();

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
    const identityMode = input.identityMode ?? "anonymous";
    const { sensitivity } = classifySensitivity(safeSummary, input.sensitivity);
    const isAnonymous = identityMode === "anonymous";
    const isPseudonymous = identityMode === "pseudonymous";

    const routeOrFeature =
      input.routeOrFeature ||
      sanitizeUrlPath(input.domAnchor?.urlPath) ||
      "general";

    const domAnchor =
      !isAnonymous && input.domAnchor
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

    const networkTraces = !isAnonymous
      ? input.networkTraces?.map((trace) => ({
          ...trace,
          urlPath: sanitizeUrlPath(trace.urlPath) ?? "/",
        }))
      : undefined;

    const breadcrumbs = !isAnonymous
      ? input.breadcrumbs?.map((crumb) => ({
          ...crumb,
          route: sanitizeUrlPath(crumb.route),
        }))
      : undefined;

    const effectiveOptIn = isAnonymous ? false : input.optInFollowup;
    const effectiveFollowupChannel = isAnonymous ? "none" : input.followupChannel;
    const effectiveUserRefHash = identityMode === "identified" ? input.userRefHash : undefined;
    const reporterDisplayName =
      identityMode === "identified" && input.reporter?.displayName
        ? scrubPii(input.reporter.displayName).text.slice(0, 120)
        : undefined;

    const blind = isPseudonymous ? generateBlindProtocol() : null;

    const fingerprint = buildFingerprint(
      scope,
      sensitivity === "restricted_compliance" ? `compliance::${routeOrFeature}` : routeOrFeature,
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
        sensitivity: maxSensitivity(existing.sensitivity, sensitivity),
        reportCount: existing.reportCount + 1,
        channels,
        optInCount: existing.optInCount + (effectiveOptIn ? 1 : 0),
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
        sensitivity,
        status: "open",
        reportCount: 1,
        channels: [input.channel],
        optInCount: effectiveOptIn ? 1 : 0,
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
      userRefHash: effectiveUserRefHash,
      optInFollowup: effectiveOptIn,
      followupChannel: effectiveFollowupChannel,
      piiRedactedCount: scrubbedSummary.redactedCount,
      injectionRiskScore: firewall.riskScore,
      quarantined: firewall.quarantined,
      matchedSecurityRules: firewall.matchedRules,
      identityMode,
      sensitivity,
      protocolCode: blind?.protocolCode,
      reporterDisplayName,
    };

    this.items.push(item);
    if (blind) {
      this.protocolIndex.set(blind.protocolCode, {
        itemId: item.id,
        claimSecretHash: blind.claimSecretHash,
      });
    }
    return {
      item,
      cluster,
      protocolCode: blind?.protocolCode,
      claimSecret: blind?.claimSecret,
    };
  }

  async listClusters(filter: ListClustersFilter): Promise<FrictionCluster[]> {
    this.pruneExpired();
    const cutoff = Date.now() - filter.sinceDays * 24 * 60 * 60 * 1000;
    const scope = filter.scope;

    return Array.from(this.clusters.values())
      .filter((c) => (!scope ? true : c.tenantId === scope.tenantId && c.projectId === scope.projectId))
      .filter((c) => (!filter.projectId ? true : c.projectId === filter.projectId))
      .filter((c) => (filter.includeCompliance ? true : c.sensitivity !== "restricted_compliance"))
      .filter((c) => Date.parse(c.lastSeenAt) >= cutoff)
      .filter((c) => (!filter.status ? true : c.status === filter.status))
      .filter((c) => (!filter.severity ? true : c.severity === filter.severity))
      .sort((a, b) => {
        const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
        return sevDiff !== 0 ? sevDiff : b.reportCount - a.reportCount;
      })
      .slice(0, filter.limit);
  }

  async getCluster(
    clusterId: string,
    scope?: TenantScope,
    includeCompliance = false
  ): Promise<FrictionCluster | null> {
    this.pruneExpired();
    const c = this.clusters.get(clusterId);
    if (!c) return null;
    if (!includeCompliance && c.sensitivity === "restricted_compliance") return null;
    if (scope && (c.tenantId !== scope.tenantId || c.projectId !== scope.projectId)) {
      return null;
    }
    return c;
  }

  async checkFeedbackStatus(
    protocolCode: string,
    claimSecret: string
  ): Promise<BlindProtocolStatusResult> {
    this.pruneExpired();
    const entry = this.protocolIndex.get(protocolCode.trim().toUpperCase());
    if (!entry) return { found: false };
    if (!verifyClaimSecretHash(claimSecret, entry.claimSecretHash)) {
      return { found: false };
    }
    const item = this.items.find((i) => i.id === entry.itemId);
    if (!item) return { found: false };
    const cluster = this.clusters.get(item.clusterId);
    if (!cluster) return { found: false };

    return {
      found: true,
      protocolCode: item.protocolCode,
      status: cluster.status,
      sensitivity: item.sensitivity,
      identityMode: item.identityMode,
      createdAt: item.createdAt,
      lastUpdatedAt: cluster.lastSeenAt,
      publicNotes: cluster.notes,
    };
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
    if (status === "resolved" && !this.clusterResolvedAt.has(clusterId)) {
      this.clusterResolvedAt.set(clusterId, new Date().toISOString());
    }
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

  async getMetricsOverview(projectId?: string): Promise<MetricsOverview> {
    this.pruneExpired();
    const items = projectId
      ? this.items.filter((i) => i.projectId === projectId)
      : this.items;
    const clusters = Array.from(this.clusters.values()).filter((c) =>
      projectId ? c.projectId === projectId : true
    );

    const byChannel: Record<string, number> = {};
    const bySeverity: Record<string, number> = {};
    const byCategory: Record<string, number> = {};
    const byStatus: Record<string, number> = {};

    let piiRedactedTotal = 0;
    let quarantinedCount = 0;
    let optInCount = 0;

    for (const item of items) {
      byChannel[item.channel] = (byChannel[item.channel] ?? 0) + 1;
      bySeverity[item.severity] = (bySeverity[item.severity] ?? 0) + 1;
      byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
      piiRedactedTotal += item.piiRedactedCount;
      if (item.quarantined) quarantinedCount += 1;
      if (item.optInFollowup) optInCount += 1;
    }

    let openClusters = 0;
    let inSprintClusters = 0;
    let resolvedClusters = 0;
    let wontFixClusters = 0;
    const durations: number[] = [];

    for (const c of clusters) {
      byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
      if (c.status === "open") openClusters += 1;
      else if (c.status === "in_sprint") inSprintClusters += 1;
      else if (c.status === "resolved") {
        resolvedClusters += 1;
        const resAt = this.clusterResolvedAt.get(c.id);
        if (resAt) {
          const diffMs = Date.parse(resAt) - Date.parse(c.firstSeenAt);
          if (Number.isFinite(diffMs) && diffMs >= 0) {
            durations.push(diffMs / (1000 * 60 * 60));
          }
        }
      } else if (c.status === "wont_fix") wontFixClusters += 1;
    }

    const totalClusters = clusters.length;
    const resolutionRate =
      totalClusters > 0 ? Number(((resolvedClusters / totalClusters) * 100).toFixed(1)) : 0;
    const avgResolutionHours =
      durations.length > 0
        ? Number((durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(2))
        : null;

    return {
      totalFeedback: items.length,
      totalClusters,
      openClusters,
      inSprintClusters,
      resolvedClusters,
      wontFixClusters,
      resolutionRate,
      avgResolutionHours,
      piiRedactedTotal,
      quarantinedCount,
      optInCount,
      byChannel,
      bySeverity,
      byCategory,
      byStatus,
    };
  }

  async getMetricsTimeseries(days: number, projectId?: string): Promise<MetricsTimeseriesPoint[]> {
    this.pruneExpired();
    const safeDays = Math.max(1, Math.min(90, Math.floor(days)));
    const buckets = new Map<string, MetricsTimeseriesPoint>();

    for (let i = safeDays - 1; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      buckets.set(d, { date: d, reports: 0, resolved: 0, piiRedactions: 0, quarantined: 0 });
    }

    for (const item of this.items) {
      if (projectId && item.projectId !== projectId) continue;
      const b = buckets.get(item.createdAt.slice(0, 10));
      if (!b) continue;
      b.reports += 1;
      b.piiRedactions += item.piiRedactedCount;
      if (item.quarantined) b.quarantined += 1;
    }

    for (const c of this.clusters.values()) {
      if (projectId && c.projectId !== projectId) continue;
      if (c.status !== "resolved") continue;
      const resAt = this.clusterResolvedAt.get(c.id);
      if (!resAt) continue;
      const b = buckets.get(resAt.slice(0, 10));
      if (b) b.resolved += 1;
    }

    return Array.from(buckets.values());
  }

  async listProjects(): Promise<ProjectSummary[]> {
    this.pruneExpired();
    const allClusters = Array.from(this.clusters.values());
    return Array.from(this.projects.values())
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((p) => ({
        ...p,
        feedbackCount: this.items.filter((i) => i.projectId === p.id).length,
        clusterCount: allClusters.filter((c) => c.projectId === p.id).length,
      }));
  }

  async createProject(params: {
    tenantId: string;
    name: string;
    allowedOrigins: string[];
  }): Promise<ProjectRecord> {
    const publicWidgetKey = `of_pub_${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 10)}`;
    const project: ProjectRecord = {
      id: makeId("prj"),
      tenantId: params.tenantId,
      name: params.name.trim(),
      allowedOrigins: params.allowedOrigins,
      publicWidgetKey,
      createdAt: new Date().toISOString(),
    };
    this.projects.set(project.id, project);
    this.widgetKeyIndex.set(publicWidgetKey, project.id);
    return project;
  }

  async updateProject(
    projectId: string,
    patch: ProjectUpdatePatch
  ): Promise<ProjectRecord | null> {
    const existing = this.projects.get(projectId);
    if (!existing) return null;
    const nextIndexNowEnabled = patch.indexNowEnabled ?? existing.indexNowEnabled ?? false;
    const nextIndexNowKey =
      nextIndexNowEnabled && !existing.indexNowKey
        ? generateIndexNowKey()
        : existing.indexNowKey;
    const updated: ProjectRecord = {
      ...existing,
      name: patch.name?.trim() || existing.name,
      allowedOrigins: patch.allowedOrigins ?? existing.allowedOrigins,
      publicSlug:
        patch.publicSlug === undefined
          ? existing.publicSlug
          : patch.publicSlug === null
            ? undefined
            : slugify(patch.publicSlug),
      publicDiscoveryEnabled:
        patch.publicDiscoveryEnabled ?? existing.publicDiscoveryEnabled ?? false,
      publicIntakeMcpEnabled:
        patch.publicIntakeMcpEnabled ?? existing.publicIntakeMcpEnabled ?? false,
      publicDescription:
        patch.publicDescription === undefined
          ? existing.publicDescription
          : patch.publicDescription ?? undefined,
      websiteUrl:
        patch.websiteUrl === undefined
          ? existing.websiteUrl
          : patch.websiteUrl ?? undefined,
      indexNowEnabled: nextIndexNowEnabled,
      indexNowKey: nextIndexNowKey,
    };
    this.projects.set(projectId, updated);
    return updated;
  }

  async getProjectByPublicSlug(slug: string): Promise<ProjectRecord | null> {
    const norm = slug.toLowerCase().trim();
    for (const p of this.projects.values()) {
      if (p.publicDiscoveryEnabled && p.publicSlug?.toLowerCase() === norm) return p;
    }
    return null;
  }

  async getProjectByIndexNowKey(key: string): Promise<ProjectRecord | null> {
    const norm = key.trim();
    for (const p of this.projects.values()) {
      if (p.indexNowEnabled && p.indexNowKey === norm) return p;
    }
    return null;
  }

  async listPublicDiscoveryProjects(): Promise<ProjectRecord[]> {
    return Array.from(this.projects.values()).filter(
      (p) => Boolean(p.publicDiscoveryEnabled && p.publicSlug)
    );
  }

  async markIndexNowSubmitted(projectId: string, submittedAtIso: string): Promise<void> {
    const existing = this.projects.get(projectId);
    if (!existing) return;
    this.projects.set(projectId, { ...existing, indexNowLastSubmittedAt: submittedAtIso });
  }

  async countUsers(): Promise<number> {
    return this.users.size;
  }

  async createUser(user: HumanUserRecord): Promise<void> {
    this.users.set(user.id, user);
  }

  async getUserByEmail(email: string): Promise<HumanUserRecord | null> {
    const norm = email.toLowerCase().trim();
    for (const u of this.users.values()) {
      if (u.email.toLowerCase().trim() === norm) return u;
    }
    return null;
  }

  async getUserById(userId: string): Promise<HumanUserRecord | null> {
    return this.users.get(userId) ?? null;
  }

  async createSession(session: HumanSessionRecord): Promise<void> {
    this.sessions.set(session.tokenHash, session);
  }

  async getSessionByTokenHash(tokenHash: string): Promise<HumanSessionRecord | null> {
    const s = this.sessions.get(tokenHash);
    if (!s) return null;
    if (Date.parse(s.expiresAt) <= Date.now()) {
      this.sessions.delete(tokenHash);
      return null;
    }
    return s;
  }

  async deleteSessionByTokenHash(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async createHumanActivation(record: HumanActivationRecord): Promise<void> {
    this.activations.set(record.tokenHash, record);
  }

  async getHumanActivationByTokenHash(tokenHash: string): Promise<HumanActivationRecord | null> {
    return this.activations.get(tokenHash) ?? null;
  }

  async consumeHumanActivation(id: string, consumedAtIso: string): Promise<void> {
    for (const [k, v] of this.activations.entries()) {
      if (v.id === id) {
        this.activations.set(k, { ...v, consumedAt: consumedAtIso });
        return;
      }
    }
  }
}
