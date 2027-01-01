import type {
  ClusterStatus,
  FeedbackSeverity,
  FrictionCluster,
  StoredFeedbackItem,
  SubmitFeedbackInput,
} from "@openfeedback/mcp-schema";
import { sanitizeUrlPath, scrubPii } from "../privacy/pii-scrubber.js";
import type { ListClustersFilter, StorageAdapter } from "./types.js";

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

function buildFingerprint(routeOrFeature: string, category: string, selector?: string): string {
  const normRoute = routeOrFeature.toLowerCase().trim().replace(/\/+$/, "") || "/";
  const normSel = (selector ?? "").toLowerCase().trim().slice(0, 80);
  return `${category}::${normRoute}::${normSel}`;
}

export class MemoryStorageAdapter implements StorageAdapter {
  private clusters = new Map<string, FrictionCluster>();
  private fingerprintIndex = new Map<string, string>();
  private items: StoredFeedbackItem[] = [];

  private pruneExpired(): void {
    const now = Date.now();
    this.items = this.items.filter((item) => Date.parse(item.expiresAt) > now);
  }

  async ingestFeedback(input: SubmitFeedbackInput, retentionDays: number) {
    this.pruneExpired();

    const scrubbedSummary = scrubPii(input.summary);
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

    const fingerprint = buildFingerprint(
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
        fingerprint,
        title: `[${input.category}] ${routeOrFeature}: ${scrubbedSummary.text.slice(0, 72)}`,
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
      clusterId,
      createdAt: nowIso,
      expiresAt,
      sanitizedSummary: scrubbedSummary.text,
      category: input.category,
      severity: input.severity,
      channel: input.channel,
      routeOrFeature,
      domAnchor,
      consoleErrors,
      userRefHash: input.userRefHash,
      optInFollowup: input.optInFollowup,
      followupChannel: input.followupChannel,
      piiRedactedCount: scrubbedSummary.redactedCount,
    };

    this.items.push(item);
    return { item, cluster };
  }

  async listClusters(filter: ListClustersFilter): Promise<FrictionCluster[]> {
    this.pruneExpired();
    const cutoff = Date.now() - filter.sinceDays * 24 * 60 * 60 * 1000;

    return Array.from(this.clusters.values())
      .filter((c) => Date.parse(c.lastSeenAt) >= cutoff)
      .filter((c) => (!filter.status ? true : c.status === filter.status))
      .filter((c) => (!filter.severity ? true : c.severity === filter.severity))
      .sort((a, b) => {
        const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
        return sevDiff !== 0 ? sevDiff : b.reportCount - a.reportCount;
      })
      .slice(0, filter.limit);
  }

  async getCluster(clusterId: string): Promise<FrictionCluster | null> {
    this.pruneExpired();
    return this.clusters.get(clusterId) ?? null;
  }

  async getClusterItems(clusterId: string, limit: number): Promise<StoredFeedbackItem[]> {
    this.pruneExpired();
    return this.items
      .filter((i) => i.clusterId === clusterId)
      .slice(-limit)
      .reverse();
  }

  async updateClusterStatus(
    clusterId: string,
    status: ClusterStatus,
    prOrCommitUrl?: string,
    notes?: string
  ): Promise<FrictionCluster | null> {
    const existing = this.clusters.get(clusterId);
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
}
