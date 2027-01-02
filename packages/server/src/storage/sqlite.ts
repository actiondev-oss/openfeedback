import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  ClusterStatus,
  FeedbackCategory,
  FeedbackChannel,
  FeedbackSeverity,
  FrictionCluster,
  IdentityMode,
  OnboardingChallengeRecord,
  ProjectRecord,
  SensitivityLevel,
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

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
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

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

export class NodeSqliteStorageAdapter implements StorageAdapter {
  private readonly db: DatabaseSync;
  private readonly dbPath: string;

  constructor(dbPath = ":memory:") {
    this.dbPath = dbPath;
    if (dbPath !== ":memory:") {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.runMigrations();
    this.pruneExpired();
  }

  close(): void {
    this.db.close();
  }

  getPath(): string {
    return this.dbPath;
  }

  private runMigrations(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tenants (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        plan TEXT NOT NULL DEFAULT 'free',
        retention_days INTEGER NOT NULL DEFAULT 60,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        allowed_origins_json TEXT NOT NULL DEFAULT '[]',
        public_widget_key TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS onboarding_challenges (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        org_name TEXT NOT NULL,
        project_name TEXT NOT NULL,
        site_origin TEXT NOT NULL,
        locale TEXT NOT NULL DEFAULT 'pt-BR',
        code_hash TEXT NOT NULL,
        magic_token_hash TEXT NOT NULL UNIQUE,
        attempts INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT NOT NULL,
        consumed_at TEXT,
        created_tenant_id TEXT,
        created_project_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS friction_clusters (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        fingerprint TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        route_or_feature TEXT NOT NULL,
        category TEXT NOT NULL,
        severity TEXT NOT NULL,
        sensitivity TEXT NOT NULL DEFAULT 'standard',
        status TEXT NOT NULL DEFAULT 'open',
        report_count INTEGER NOT NULL DEFAULT 1,
        channels_json TEXT NOT NULL DEFAULT '[]',
        opt_in_count INTEGER NOT NULL DEFAULT 0,
        first_seen_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        resolved_at TEXT,
        pr_or_commit_url TEXT,
        notes TEXT
      );

      CREATE TABLE IF NOT EXISTS feedback_items (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        cluster_id TEXT NOT NULL REFERENCES friction_clusters(id) ON DELETE CASCADE,
        sanitized_summary TEXT NOT NULL,
        category TEXT NOT NULL,
        severity TEXT NOT NULL,
        channel TEXT NOT NULL,
        route_or_feature TEXT NOT NULL,
        dom_anchor_json TEXT,
        console_errors_json TEXT,
        user_ref_hash TEXT,
        opt_in_followup INTEGER NOT NULL DEFAULT 0,
        followup_channel TEXT,
        pii_redacted_count INTEGER NOT NULL DEFAULT 0,
        injection_risk_score INTEGER NOT NULL DEFAULT 0,
        quarantined INTEGER NOT NULL DEFAULT 0,
        matched_security_rules_json TEXT,
        identity_mode TEXT NOT NULL DEFAULT 'anonymous',
        sensitivity TEXT NOT NULL DEFAULT 'standard',
        protocol_code TEXT UNIQUE,
        claim_secret_hash TEXT,
        reporter_display_name TEXT,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS human_users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        tenant_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'owner',
        compliance_clearance INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS human_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES human_users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS human_activations (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        org_name TEXT NOT NULL,
        tenant_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        consumed_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_clusters_tenant_project ON friction_clusters(tenant_id, project_id);
      CREATE INDEX IF NOT EXISTS idx_clusters_last_seen ON friction_clusters(last_seen_at);
      CREATE INDEX IF NOT EXISTS idx_items_cluster ON feedback_items(cluster_id);
      CREATE INDEX IF NOT EXISTS idx_items_project ON feedback_items(project_id);
      CREATE INDEX IF NOT EXISTS idx_items_expires ON feedback_items(expires_at);
    `);

    // Additive migrations for older databases created before RFC-0002 / RFC-0007
    this.ensureColumn("friction_clusters", "resolved_at", "TEXT");
    this.ensureColumn("friction_clusters", "sensitivity", "TEXT NOT NULL DEFAULT 'standard'");
    this.ensureColumn("feedback_items", "injection_risk_score", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("feedback_items", "quarantined", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("feedback_items", "matched_security_rules_json", "TEXT");
    this.ensureColumn("feedback_items", "identity_mode", "TEXT NOT NULL DEFAULT 'anonymous'");
    this.ensureColumn("feedback_items", "sensitivity", "TEXT NOT NULL DEFAULT 'standard'");
    this.ensureColumn("feedback_items", "protocol_code", "TEXT");
    this.ensureColumn("feedback_items", "claim_secret_hash", "TEXT");
    this.ensureColumn("feedback_items", "reporter_display_name", "TEXT");
    this.ensureColumn("projects", "public_slug", "TEXT");
    this.ensureColumn("projects", "public_discovery_enabled", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("projects", "public_intake_mcp_enabled", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("projects", "public_description", "TEXT");
    this.ensureColumn("projects", "website_url", "TEXT");
    this.ensureColumn("projects", "indexnow_enabled", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("projects", "indexnow_key", "TEXT");
    this.ensureColumn("projects", "indexnow_last_submitted_at", "TEXT");
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }

  private pruneExpired(): void {
    const nowIso = new Date().toISOString();
    this.db.prepare("DELETE FROM feedback_items WHERE expires_at <= ?").run(nowIso);
  }

  private mapCluster(r: Record<string, unknown>): FrictionCluster {
    return {
      id: String(r.id),
      tenantId: String(r.tenant_id),
      projectId: String(r.project_id),
      fingerprint: String(r.fingerprint),
      title: String(r.title),
      routeOrFeature: String(r.route_or_feature),
      category: String(r.category) as FeedbackCategory,
      severity: String(r.severity) as FeedbackSeverity,
      sensitivity: (r.sensitivity ? String(r.sensitivity) : "standard") as SensitivityLevel,
      status: String(r.status) as ClusterStatus,
      reportCount: Number(r.report_count),
      channels: parseJson<FeedbackChannel[]>(r.channels_json as string | null, []),
      optInCount: Number(r.opt_in_count),
      firstSeenAt: String(r.first_seen_at),
      lastSeenAt: String(r.last_seen_at),
      prOrCommitUrl: r.pr_or_commit_url ? String(r.pr_or_commit_url) : undefined,
      notes: r.notes ? String(r.notes) : undefined,
    };
  }

  async ingestFeedback(
    input: SubmitFeedbackInput,
    retentionDays: number,
    scope: TenantScope = DEFAULT_SCOPE
  ): Promise<{
    item: StoredFeedbackItem;
    cluster: FrictionCluster;
    protocolCode?: string;
    claimSecret?: string;
  }> {
    this.pruneExpired();

    const scrubbedSummary = scrubPii(input.summary);
    const firewall = scanPromptInjection(scrubbedSummary.text);
    const safeSummary = firewall.safeText;
    const identityMode: IdentityMode = input.identityMode ?? "anonymous";
    const { sensitivity } = classifySensitivity(safeSummary, input.sensitivity);
    const isAnonymous = identityMode === "anonymous";
    const isPseudonymous = identityMode === "pseudonymous";

    const routeOrFeature =
      input.routeOrFeature || sanitizeUrlPath(input.domAnchor?.urlPath) || "general";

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

    const existingRow = this.db
      .prepare("SELECT * FROM friction_clusters WHERE fingerprint = ? LIMIT 1")
      .get(fingerprint) as Record<string, unknown> | undefined;

    let cluster: FrictionCluster;

    if (existingRow) {
      const existing = this.mapCluster(existingRow);
      const upgradedSeverity =
        SEVERITY_RANK[input.severity] > SEVERITY_RANK[existing.severity]
          ? input.severity
          : existing.severity;
      const upgradedSensitivity = maxSensitivity(existing.sensitivity, sensitivity);

      const channels = existing.channels.includes(input.channel)
        ? existing.channels
        : [...existing.channels, input.channel];

      const reportCount = existing.reportCount + 1;
      const optInCount = existing.optInCount + (effectiveOptIn ? 1 : 0);

      this.db
        .prepare(
          `UPDATE friction_clusters
           SET severity = ?, sensitivity = ?, report_count = ?, channels_json = ?, opt_in_count = ?, last_seen_at = ?
           WHERE id = ?`
        )
        .run(
          upgradedSeverity,
          upgradedSensitivity,
          reportCount,
          JSON.stringify(channels),
          optInCount,
          nowIso,
          existing.id
        );

      cluster = {
        ...existing,
        severity: upgradedSeverity,
        sensitivity: upgradedSensitivity,
        reportCount,
        channels,
        optInCount,
        lastSeenAt: nowIso,
      };
    } else {
      const clusterId = makeId("clu");
      const title = `[${input.category}] ${routeOrFeature}: ${safeSummary.slice(0, 72)}`;
      const channels: FeedbackChannel[] = [input.channel];
      const optInCount = effectiveOptIn ? 1 : 0;

      this.db
        .prepare(
          `INSERT INTO friction_clusters (
            id, tenant_id, project_id, fingerprint, title, route_or_feature,
            category, severity, sensitivity, status, report_count, channels_json, opt_in_count,
            first_seen_at, last_seen_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 1, ?, ?, ?, ?)`
        )
        .run(
          clusterId,
          scope.tenantId,
          scope.projectId,
          fingerprint,
          title,
          routeOrFeature,
          input.category,
          input.severity,
          sensitivity,
          JSON.stringify(channels),
          optInCount,
          nowIso,
          nowIso
        );

      cluster = {
        id: clusterId,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        fingerprint,
        title,
        routeOrFeature,
        category: input.category,
        severity: input.severity,
        sensitivity,
        status: "open",
        reportCount: 1,
        channels,
        optInCount,
        firstSeenAt: nowIso,
        lastSeenAt: nowIso,
      };
    }

    const itemId = makeId("fb");
    const forensicPayload =
      domAnchor || networkTraces || breadcrumbs
        ? JSON.stringify({ domAnchor, networkTraces, breadcrumbs })
        : null;

    this.db
      .prepare(
        `INSERT INTO feedback_items (
          id, tenant_id, project_id, cluster_id, sanitized_summary, category, severity,
          channel, route_or_feature, dom_anchor_json, console_errors_json, user_ref_hash,
          opt_in_followup, followup_channel, pii_redacted_count, injection_risk_score,
          quarantined, matched_security_rules_json, identity_mode, sensitivity,
          protocol_code, claim_secret_hash, reporter_display_name, created_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        itemId,
        scope.tenantId,
        scope.projectId,
        cluster.id,
        safeSummary,
        input.category,
        input.severity,
        input.channel,
        routeOrFeature,
        forensicPayload,
        consoleErrors ? JSON.stringify(consoleErrors) : null,
        effectiveUserRefHash ?? null,
        effectiveOptIn ? 1 : 0,
        effectiveFollowupChannel,
        scrubbedSummary.redactedCount,
        firewall.riskScore,
        firewall.quarantined ? 1 : 0,
        firewall.matchedRules.length ? JSON.stringify(firewall.matchedRules) : null,
        identityMode,
        sensitivity,
        blind?.protocolCode ?? null,
        blind?.claimSecretHash ?? null,
        reporterDisplayName ?? null,
        nowIso,
        expiresAt
      );

    const item: StoredFeedbackItem = {
      id: itemId,
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      clusterId: cluster.id,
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

    return {
      item,
      cluster,
      protocolCode: blind?.protocolCode,
      claimSecret: blind?.claimSecret,
    };
  }

  async listClusters(filter: ListClustersFilter): Promise<FrictionCluster[]> {
    this.pruneExpired();
    const cutoffIso = new Date(
      Date.now() - filter.sinceDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const clauses = ["last_seen_at >= ?"];
    const params: Array<string | number> = [cutoffIso];

    if (filter.scope) {
      clauses.push("tenant_id = ?", "project_id = ?");
      params.push(filter.scope.tenantId, filter.scope.projectId);
    } else if (filter.projectId) {
      clauses.push("project_id = ?");
      params.push(filter.projectId);
    }
    if (filter.status) {
      clauses.push("status = ?");
      params.push(filter.status);
    }
    if (filter.severity) {
      clauses.push("severity = ?");
      params.push(filter.severity);
    }
    if (!filter.includeCompliance) {
      clauses.push("sensitivity != 'restricted_compliance'");
    }

    const rows = this.db
      .prepare(
        `SELECT * FROM friction_clusters
         WHERE ${clauses.join(" AND ")}
         ORDER BY report_count DESC, last_seen_at DESC
         LIMIT ?`
      )
      .all(...params, filter.limit) as Array<Record<string, unknown>>;

    return rows
      .map((r) => this.mapCluster(r))
      .sort((a, b) => {
        const diff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
        return diff !== 0 ? diff : b.reportCount - a.reportCount;
      });
  }

  async getCluster(
    clusterId: string,
    scope?: TenantScope,
    includeCompliance = false
  ): Promise<FrictionCluster | null> {
    this.pruneExpired();
    const row = scope
      ? (this.db
          .prepare(
            "SELECT * FROM friction_clusters WHERE id = ? AND tenant_id = ? AND project_id = ? LIMIT 1"
          )
          .get(clusterId, scope.tenantId, scope.projectId) as Record<string, unknown> | undefined)
      : (this.db
          .prepare("SELECT * FROM friction_clusters WHERE id = ? LIMIT 1")
          .get(clusterId) as Record<string, unknown> | undefined);

    if (!row) return null;
    const mapped = this.mapCluster(row);
    if (!includeCompliance && mapped.sensitivity === "restricted_compliance") return null;
    return mapped;
  }

  async checkFeedbackStatus(
    protocolCode: string,
    claimSecret: string
  ): Promise<BlindProtocolStatusResult> {
    this.pruneExpired();
    const row = this.db
      .prepare(
        `SELECT fi.protocol_code, fi.claim_secret_hash, fi.sensitivity, fi.identity_mode, fi.created_at,
                fc.status, fc.last_seen_at, fc.notes
         FROM feedback_items fi
         INNER JOIN friction_clusters fc ON fc.id = fi.cluster_id
         WHERE UPPER(fi.protocol_code) = UPPER(?) LIMIT 1`
      )
      .get(protocolCode.trim()) as Record<string, unknown> | undefined;

    if (!row || !row.claim_secret_hash) return { found: false };
    if (!verifyClaimSecretHash(claimSecret, String(row.claim_secret_hash))) {
      return { found: false };
    }

    return {
      found: true,
      protocolCode: String(row.protocol_code),
      status: String(row.status) as ClusterStatus,
      sensitivity: (row.sensitivity ? String(row.sensitivity) : "standard") as SensitivityLevel,
      identityMode: (row.identity_mode ? String(row.identity_mode) : "pseudonymous") as IdentityMode,
      createdAt: String(row.created_at),
      lastUpdatedAt: String(row.last_seen_at),
      publicNotes: row.notes ? String(row.notes) : undefined,
    };
  }

  async getClusterItems(
    clusterId: string,
    limit: number,
    scope?: TenantScope
  ): Promise<StoredFeedbackItem[]> {
    this.pruneExpired();
    const nowIso = new Date().toISOString();
    const rows = scope
      ? (this.db
          .prepare(
            `SELECT * FROM feedback_items
             WHERE cluster_id = ? AND tenant_id = ? AND project_id = ? AND expires_at > ?
             ORDER BY created_at DESC LIMIT ?`
          )
          .all(clusterId, scope.tenantId, scope.projectId, nowIso, limit) as Array<
          Record<string, unknown>
        >)
      : (this.db
          .prepare(
            `SELECT * FROM feedback_items
             WHERE cluster_id = ? AND expires_at > ?
             ORDER BY created_at DESC LIMIT ?`
          )
          .all(clusterId, nowIso, limit) as Array<Record<string, unknown>>);

    return rows.map((r) => {
      const forensic = parseJson<{
        domAnchor?: StoredFeedbackItem["domAnchor"];
        networkTraces?: StoredFeedbackItem["networkTraces"];
        breadcrumbs?: StoredFeedbackItem["breadcrumbs"];
      }>(r.dom_anchor_json as string | null, {});
      return {
        id: String(r.id),
        tenantId: String(r.tenant_id),
        projectId: String(r.project_id),
        clusterId: String(r.cluster_id),
        createdAt: String(r.created_at),
        expiresAt: String(r.expires_at),
        sanitizedSummary: String(r.sanitized_summary),
        category: String(r.category) as FeedbackCategory,
        severity: String(r.severity) as FeedbackSeverity,
        channel: String(r.channel) as FeedbackChannel,
        routeOrFeature: String(r.route_or_feature),
        domAnchor: forensic.domAnchor,
        consoleErrors: parseJson(r.console_errors_json as string | null, undefined),
        networkTraces: forensic.networkTraces,
        breadcrumbs: forensic.breadcrumbs,
        userRefHash: r.user_ref_hash ? String(r.user_ref_hash) : undefined,
        optInFollowup: Boolean(r.opt_in_followup),
        followupChannel: (r.followup_channel
          ? String(r.followup_channel)
          : "none") as StoredFeedbackItem["followupChannel"],
        piiRedactedCount: Number(r.pii_redacted_count ?? 0),
        injectionRiskScore: Number(r.injection_risk_score ?? 0),
        quarantined: Boolean(r.quarantined),
        matchedSecurityRules: parseJson<string[]>(
          r.matched_security_rules_json as string | null,
          []
        ),
        identityMode: (r.identity_mode ? String(r.identity_mode) : "anonymous") as IdentityMode,
        sensitivity: (r.sensitivity ? String(r.sensitivity) : "standard") as SensitivityLevel,
        protocolCode: r.protocol_code ? String(r.protocol_code) : undefined,
        reporterDisplayName: r.reporter_display_name
          ? String(r.reporter_display_name)
          : undefined,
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

    const resolvedAt = status === "resolved" ? new Date().toISOString() : null;
    this.db
      .prepare(
        `UPDATE friction_clusters
         SET status = ?, pr_or_commit_url = ?, notes = ?, resolved_at = COALESCE(?, resolved_at)
         WHERE id = ?`
      )
      .run(
        status,
        prOrCommitUrl ?? existing.prOrCommitUrl ?? null,
        notes ?? existing.notes ?? null,
        resolvedAt,
        clusterId
      );

    return {
      ...existing,
      status,
      prOrCommitUrl: prOrCommitUrl ?? existing.prOrCommitUrl,
      notes: notes ?? existing.notes,
    };
  }

  // Multi-tenant & Onboarding persistence
  async createOnboardingChallenge(challenge: OnboardingChallengeRecord): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO onboarding_challenges (
          id, email, org_name, project_name, site_origin, locale,
          code_hash, magic_token_hash, attempts, expires_at,
          consumed_at, created_tenant_id, created_project_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        challenge.id,
        challenge.email,
        challenge.orgName,
        challenge.projectName,
        challenge.siteOrigin,
        challenge.locale,
        challenge.codeHash,
        challenge.magicTokenHash,
        challenge.attempts,
        challenge.expiresAt,
        challenge.consumedAt ?? null,
        challenge.createdTenantId ?? null,
        challenge.createdProjectId ?? null,
        challenge.createdAt
      );
  }

  private mapChallenge(r: Record<string, unknown>): OnboardingChallengeRecord {
    return {
      id: String(r.id),
      email: String(r.email),
      orgName: String(r.org_name),
      projectName: String(r.project_name),
      siteOrigin: String(r.site_origin),
      locale: (r.locale === "en-US" ? "en-US" : "pt-BR") as "pt-BR" | "en-US",
      codeHash: String(r.code_hash),
      magicTokenHash: String(r.magic_token_hash),
      attempts: Number(r.attempts),
      expiresAt: String(r.expires_at),
      consumedAt: r.consumed_at ? String(r.consumed_at) : undefined,
      createdTenantId: r.created_tenant_id ? String(r.created_tenant_id) : undefined,
      createdProjectId: r.created_project_id ? String(r.created_project_id) : undefined,
      createdAt: String(r.created_at),
    };
  }

  async getOnboardingChallenge(challengeId: string): Promise<OnboardingChallengeRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM onboarding_challenges WHERE id = ? LIMIT 1")
      .get(challengeId) as Record<string, unknown> | undefined;
    return row ? this.mapChallenge(row) : null;
  }

  async findOnboardingChallengeByMagicHash(
    magicTokenHash: string
  ): Promise<OnboardingChallengeRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM onboarding_challenges WHERE magic_token_hash = ? LIMIT 1")
      .get(magicTokenHash) as Record<string, unknown> | undefined;
    return row ? this.mapChallenge(row) : null;
  }

  async updateOnboardingChallenge(challenge: OnboardingChallengeRecord): Promise<void> {
    this.db
      .prepare(
        `UPDATE onboarding_challenges
         SET attempts = ?, consumed_at = ?, created_tenant_id = ?, created_project_id = ?
         WHERE id = ?`
      )
      .run(
        challenge.attempts,
        challenge.consumedAt ?? null,
        challenge.createdTenantId ?? null,
        challenge.createdProjectId ?? null,
        challenge.id
      );
  }

  async countRecentChallengesForEmail(email: string, windowMs: number): Promise<number> {
    const cutoffIso = new Date(Date.now() - windowMs).toISOString();
    const row = this.db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM onboarding_challenges WHERE LOWER(email) = LOWER(?) AND created_at >= ?"
      )
      .get(email.trim(), cutoffIso) as { cnt?: number } | undefined;
    return Number(row?.cnt ?? 0);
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

    this.db
      .prepare(
        "INSERT INTO tenants (id, slug, name, plan, retention_days, created_at) VALUES (?, ?, ?, 'free', ?, ?)"
      )
      .run(tenantId, slug, params.orgName, params.retentionDays, nowIso);

    this.db
      .prepare(
        "INSERT INTO projects (id, tenant_id, name, allowed_origins_json, public_widget_key, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .run(
        projectId,
        tenantId,
        params.projectName,
        JSON.stringify([params.siteOrigin]),
        publicWidgetKey,
        nowIso
      );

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

  private mapProject(r: Record<string, unknown>): ProjectRecord {
    return {
      id: String(r.id),
      tenantId: String(r.tenant_id),
      name: String(r.name),
      allowedOrigins: parseJson<string[]>(r.allowed_origins_json as string | null, []),
      publicWidgetKey: String(r.public_widget_key),
      createdAt: String(r.created_at),
      publicSlug: r.public_slug ? String(r.public_slug) : undefined,
      publicDiscoveryEnabled: Boolean(r.public_discovery_enabled),
      publicIntakeMcpEnabled: Boolean(r.public_intake_mcp_enabled),
      publicDescription: r.public_description ? String(r.public_description) : undefined,
      websiteUrl: r.website_url ? String(r.website_url) : undefined,
      indexNowEnabled: Boolean(r.indexnow_enabled),
      indexNowKey: r.indexnow_key ? String(r.indexnow_key) : undefined,
      indexNowLastSubmittedAt: r.indexnow_last_submitted_at
        ? String(r.indexnow_last_submitted_at)
        : undefined,
    };
  }

  async getProjectById(projectId: string): Promise<ProjectRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM projects WHERE id = ? LIMIT 1")
      .get(projectId) as Record<string, unknown> | undefined;
    return row ? this.mapProject(row) : null;
  }

  async getProjectByWidgetKey(publicWidgetKey: string): Promise<ProjectRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM projects WHERE public_widget_key = ? LIMIT 1")
      .get(publicWidgetKey) as Record<string, unknown> | undefined;
    return row ? this.mapProject(row) : null;
  }

  async countFeedbackForProject(projectId: string): Promise<number> {
    this.pruneExpired();
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM feedback_items WHERE project_id = ?")
      .get(projectId) as { cnt?: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  // Dashboard Metrics & Project Management (RFC-0007)
  async getMetricsOverview(projectId?: string): Promise<MetricsOverview> {
    this.pruneExpired();
    const itemRows = projectId
      ? (this.db
          .prepare(
            "SELECT channel, severity, category, pii_redacted_count, quarantined, opt_in_followup FROM feedback_items WHERE project_id = ?"
          )
          .all(projectId) as Array<Record<string, unknown>>)
      : (this.db
          .prepare(
            "SELECT channel, severity, category, pii_redacted_count, quarantined, opt_in_followup FROM feedback_items"
          )
          .all() as Array<Record<string, unknown>>);

    const clusterRows = projectId
      ? (this.db
          .prepare(
            "SELECT status, first_seen_at, resolved_at FROM friction_clusters WHERE project_id = ?"
          )
          .all(projectId) as Array<Record<string, unknown>>)
      : (this.db
          .prepare("SELECT status, first_seen_at, resolved_at FROM friction_clusters")
          .all() as Array<Record<string, unknown>>);

    const byChannel: Record<string, number> = {};
    const bySeverity: Record<string, number> = {};
    const byCategory: Record<string, number> = {};
    const byStatus: Record<string, number> = {};

    let piiRedactedTotal = 0;
    let quarantinedCount = 0;
    let optInCount = 0;

    for (const item of itemRows) {
      const ch = String(item.channel);
      const sev = String(item.severity);
      const cat = String(item.category);
      byChannel[ch] = (byChannel[ch] ?? 0) + 1;
      bySeverity[sev] = (bySeverity[sev] ?? 0) + 1;
      byCategory[cat] = (byCategory[cat] ?? 0) + 1;
      piiRedactedTotal += Number(item.pii_redacted_count ?? 0);
      if (Number(item.quarantined ?? 0) > 0) quarantinedCount += 1;
      if (Number(item.opt_in_followup ?? 0) > 0) optInCount += 1;
    }

    let openClusters = 0;
    let inSprintClusters = 0;
    let resolvedClusters = 0;
    let wontFixClusters = 0;
    const resolutionDurationsHours: number[] = [];

    for (const cl of clusterRows) {
      const st = String(cl.status);
      byStatus[st] = (byStatus[st] ?? 0) + 1;
      if (st === "open") openClusters += 1;
      else if (st === "in_sprint") inSprintClusters += 1;
      else if (st === "resolved") {
        resolvedClusters += 1;
        if (cl.resolved_at && cl.first_seen_at) {
          const diffMs = Date.parse(String(cl.resolved_at)) - Date.parse(String(cl.first_seen_at));
          if (Number.isFinite(diffMs) && diffMs >= 0) {
            resolutionDurationsHours.push(diffMs / (1000 * 60 * 60));
          }
        }
      } else if (st === "wont_fix") wontFixClusters += 1;
    }

    const totalClusters = clusterRows.length;
    const resolutionRate =
      totalClusters > 0 ? Number(((resolvedClusters / totalClusters) * 100).toFixed(1)) : 0;
    const avgResolutionHours =
      resolutionDurationsHours.length > 0
        ? Number(
            (
              resolutionDurationsHours.reduce((acc, v) => acc + v, 0) /
              resolutionDurationsHours.length
            ).toFixed(2)
          )
        : null;

    return {
      totalFeedback: itemRows.length,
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

    const cutoffIso = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000).toISOString();

    const items = projectId
      ? (this.db
          .prepare(
            "SELECT created_at, pii_redacted_count, quarantined FROM feedback_items WHERE project_id = ? AND created_at >= ?"
          )
          .all(projectId, cutoffIso) as Array<Record<string, unknown>>)
      : (this.db
          .prepare(
            "SELECT created_at, pii_redacted_count, quarantined FROM feedback_items WHERE created_at >= ?"
          )
          .all(cutoffIso) as Array<Record<string, unknown>>);

    for (const item of items) {
      const key = dayKey(String(item.created_at));
      const b = buckets.get(key);
      if (!b) continue;
      b.reports += 1;
      b.piiRedactions += Number(item.pii_redacted_count ?? 0);
      if (Number(item.quarantined ?? 0) > 0) b.quarantined += 1;
    }

    const resolvedClusters = projectId
      ? (this.db
          .prepare(
            "SELECT resolved_at FROM friction_clusters WHERE project_id = ? AND status = 'resolved' AND resolved_at >= ?"
          )
          .all(projectId, cutoffIso) as Array<Record<string, unknown>>)
      : (this.db
          .prepare(
            "SELECT resolved_at FROM friction_clusters WHERE status = 'resolved' AND resolved_at >= ?"
          )
          .all(cutoffIso) as Array<Record<string, unknown>>);

    for (const cl of resolvedClusters) {
      if (!cl.resolved_at) continue;
      const key = dayKey(String(cl.resolved_at));
      const b = buckets.get(key);
      if (b) b.resolved += 1;
    }

    return Array.from(buckets.values());
  }

  async listProjects(): Promise<ProjectSummary[]> {
    this.pruneExpired();
    const rows = this.db
      .prepare("SELECT * FROM projects ORDER BY created_at DESC")
      .all() as Array<Record<string, unknown>>;

    return rows.map((r) => {
      const project = this.mapProject(r);
      const fbRow = this.db
        .prepare("SELECT COUNT(*) AS cnt FROM feedback_items WHERE project_id = ?")
        .get(project.id) as { cnt?: number } | undefined;
      const clRow = this.db
        .prepare("SELECT COUNT(*) AS cnt FROM friction_clusters WHERE project_id = ?")
        .get(project.id) as { cnt?: number } | undefined;

      return {
        ...project,
        feedbackCount: Number(fbRow?.cnt ?? 0),
        clusterCount: Number(clRow?.cnt ?? 0),
      };
    });
  }

  async createProject(params: {
    tenantId: string;
    name: string;
    allowedOrigins: string[];
  }): Promise<ProjectRecord> {
    const projectId = makeId("prj");
    const publicWidgetKey = `of_pub_${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 10)}`;
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        "INSERT INTO projects (id, tenant_id, name, allowed_origins_json, public_widget_key, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .run(
        projectId,
        params.tenantId,
        params.name.trim(),
        JSON.stringify(params.allowedOrigins),
        publicWidgetKey,
        nowIso
      );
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
    const nextPublicSlug =
      patch.publicSlug === undefined
        ? existing.publicSlug
        : patch.publicSlug === null || patch.publicSlug.trim() === ""
          ? undefined
          : slugify(patch.publicSlug);
    const nextPublicDiscovery =
      patch.publicDiscoveryEnabled ?? existing.publicDiscoveryEnabled ?? false;
    const nextPublicIntake =
      patch.publicIntakeMcpEnabled ?? existing.publicIntakeMcpEnabled ?? false;
    const nextDescription =
      patch.publicDescription === undefined
        ? existing.publicDescription
        : patch.publicDescription?.trim() || undefined;
    const nextWebsiteUrl =
      patch.websiteUrl === undefined
        ? existing.websiteUrl
        : patch.websiteUrl?.trim() || undefined;
    const nextIndexNowEnabled = patch.indexNowEnabled ?? existing.indexNowEnabled ?? false;
    const nextIndexNowKey =
      nextIndexNowEnabled && !existing.indexNowKey
        ? generateIndexNowKey()
        : existing.indexNowKey;

    this.db
      .prepare(
        `UPDATE projects
         SET name = ?, allowed_origins_json = ?, public_slug = ?,
             public_discovery_enabled = ?, public_intake_mcp_enabled = ?,
             public_description = ?, website_url = ?,
             indexnow_enabled = ?, indexnow_key = ?
         WHERE id = ?`
      )
      .run(
        nextName,
        JSON.stringify(nextOrigins),
        nextPublicSlug ?? null,
        nextPublicDiscovery ? 1 : 0,
        nextPublicIntake ? 1 : 0,
        nextDescription ?? null,
        nextWebsiteUrl ?? null,
        nextIndexNowEnabled ? 1 : 0,
        nextIndexNowKey ?? null,
        projectId
      );

    return {
      ...existing,
      name: nextName,
      allowedOrigins: nextOrigins,
      publicSlug: nextPublicSlug,
      publicDiscoveryEnabled: nextPublicDiscovery,
      publicIntakeMcpEnabled: nextPublicIntake,
      publicDescription: nextDescription,
      websiteUrl: nextWebsiteUrl,
      indexNowEnabled: nextIndexNowEnabled,
      indexNowKey: nextIndexNowKey,
    };
  }

  async getProjectByPublicSlug(slug: string): Promise<ProjectRecord | null> {
    const row = this.db
      .prepare(
        "SELECT * FROM projects WHERE public_discovery_enabled = 1 AND LOWER(public_slug) = LOWER(?) LIMIT 1"
      )
      .get(slug.trim()) as Record<string, unknown> | undefined;
    return row ? this.mapProject(row) : null;
  }

  async getProjectByIndexNowKey(key: string): Promise<ProjectRecord | null> {
    const row = this.db
      .prepare(
        "SELECT * FROM projects WHERE indexnow_enabled = 1 AND indexnow_key = ? LIMIT 1"
      )
      .get(key.trim()) as Record<string, unknown> | undefined;
    return row ? this.mapProject(row) : null;
  }

  async listPublicDiscoveryProjects(): Promise<ProjectRecord[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM projects WHERE public_discovery_enabled = 1 AND public_slug IS NOT NULL ORDER BY created_at DESC"
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapProject(r));
  }

  async markIndexNowSubmitted(projectId: string, submittedAtIso: string): Promise<void> {
    this.db
      .prepare("UPDATE projects SET indexnow_last_submitted_at = ? WHERE id = ?")
      .run(submittedAtIso, projectId);
  }

  async countUsers(): Promise<number> {
    const row = this.db.prepare("SELECT COUNT(*) AS cnt FROM human_users").get() as
      | { cnt?: number }
      | undefined;
    return Number(row?.cnt ?? 0);
  }

  async createUser(user: HumanUserRecord): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO human_users (
          id, email, name, password_hash, tenant_id, role, compliance_clearance, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        user.id,
        user.email.toLowerCase().trim(),
        user.name,
        user.passwordHash,
        user.tenantId,
        user.role,
        user.complianceClearance ? 1 : 0,
        user.createdAt
      );
  }

  private mapUser(r: Record<string, unknown>): HumanUserRecord {
    return {
      id: String(r.id),
      email: String(r.email),
      name: String(r.name),
      passwordHash: String(r.password_hash),
      tenantId: String(r.tenant_id),
      role: String(r.role) as HumanUserRecord["role"],
      complianceClearance: Boolean(r.compliance_clearance),
      createdAt: String(r.created_at),
    };
  }

  async getUserByEmail(email: string): Promise<HumanUserRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM human_users WHERE LOWER(email) = LOWER(?) LIMIT 1")
      .get(email.trim()) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row) : null;
  }

  async getUserById(userId: string): Promise<HumanUserRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM human_users WHERE id = ? LIMIT 1")
      .get(userId) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row) : null;
  }

  async createSession(session: HumanSessionRecord): Promise<void> {
    this.db
      .prepare(
        "INSERT INTO human_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)"
      )
      .run(session.id, session.userId, session.tokenHash, session.expiresAt, session.createdAt);
  }

  async getSessionByTokenHash(tokenHash: string): Promise<HumanSessionRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM human_sessions WHERE token_hash = ? LIMIT 1")
      .get(tokenHash) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (Date.parse(String(row.expires_at)) <= Date.now()) {
      this.db.prepare("DELETE FROM human_sessions WHERE token_hash = ?").run(tokenHash);
      return null;
    }
    return {
      id: String(row.id),
      userId: String(row.user_id),
      tokenHash: String(row.token_hash),
      expiresAt: String(row.expires_at),
      createdAt: String(row.created_at),
    };
  }

  async deleteSessionByTokenHash(tokenHash: string): Promise<void> {
    this.db.prepare("DELETE FROM human_sessions WHERE token_hash = ?").run(tokenHash);
  }

  async createHumanActivation(record: HumanActivationRecord): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO human_activations (
          id, email, org_name, tenant_id, token_hash, expires_at, consumed_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.id,
        record.email.toLowerCase().trim(),
        record.orgName,
        record.tenantId,
        record.tokenHash,
        record.expiresAt,
        record.consumedAt ?? null,
        record.createdAt
      );
  }

  async getHumanActivationByTokenHash(tokenHash: string): Promise<HumanActivationRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM human_activations WHERE token_hash = ? LIMIT 1")
      .get(tokenHash) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      email: String(row.email),
      orgName: String(row.org_name),
      tenantId: String(row.tenant_id),
      tokenHash: String(row.token_hash),
      expiresAt: String(row.expires_at),
      consumedAt: row.consumed_at ? String(row.consumed_at) : undefined,
      createdAt: String(row.created_at),
    };
  }

  async consumeHumanActivation(id: string, consumedAtIso: string): Promise<void> {
    this.db
      .prepare("UPDATE human_activations SET consumed_at = ? WHERE id = ?")
      .run(consumedAtIso, id);
  }
}
