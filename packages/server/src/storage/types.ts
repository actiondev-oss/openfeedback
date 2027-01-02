import type {
  ClusterStatus,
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

export interface TenantScope {
  tenantId: string;
  projectId: string;
}

export interface ListClustersFilter {
  scope?: TenantScope;
  projectId?: string;
  status?: ClusterStatus;
  severity?: FeedbackSeverity;
  includeCompliance?: boolean;
  limit: number;
  sinceDays: number;
}

export interface BlindProtocolStatusResult {
  found: boolean;
  protocolCode?: string;
  status?: ClusterStatus;
  sensitivity?: SensitivityLevel;
  identityMode?: IdentityMode;
  createdAt?: string;
  lastUpdatedAt?: string;
  publicNotes?: string;
}

export interface MetricsOverview {
  totalFeedback: number;
  totalClusters: number;
  openClusters: number;
  inSprintClusters: number;
  resolvedClusters: number;
  wontFixClusters: number;
  resolutionRate: number;
  avgResolutionHours: number | null;
  piiRedactedTotal: number;
  quarantinedCount: number;
  optInCount: number;
  byChannel: Record<string, number>;
  bySeverity: Record<string, number>;
  byCategory: Record<string, number>;
  byStatus: Record<string, number>;
}

export interface MetricsTimeseriesPoint {
  date: string;
  reports: number;
  resolved: number;
  piiRedactions: number;
  quarantined: number;
}

export interface ProjectUpdatePatch {
  name?: string;
  allowedOrigins?: string[];
  publicSlug?: string | null;
  publicDiscoveryEnabled?: boolean;
  publicIntakeMcpEnabled?: boolean;
  publicDescription?: string | null;
  websiteUrl?: string | null;
  indexNowEnabled?: boolean;
}

export interface ProjectSummary extends ProjectRecord {
  feedbackCount: number;
  clusterCount: number;
}

export interface StorageAdapter {
  ingestFeedback(
    input: SubmitFeedbackInput,
    retentionDays: number,
    scope?: TenantScope
  ): Promise<{
    item: StoredFeedbackItem;
    cluster: FrictionCluster;
    protocolCode?: string;
    claimSecret?: string;
  }>;
  listClusters(filter: ListClustersFilter): Promise<FrictionCluster[]>;
  getCluster(
    clusterId: string,
    scope?: TenantScope,
    includeCompliance?: boolean
  ): Promise<FrictionCluster | null>;
  checkFeedbackStatus(
    protocolCode: string,
    claimSecret: string
  ): Promise<BlindProtocolStatusResult>;
  getClusterItems(
    clusterId: string,
    limit: number,
    scope?: TenantScope
  ): Promise<StoredFeedbackItem[]>;
  updateClusterStatus(
    clusterId: string,
    status: ClusterStatus,
    prOrCommitUrl?: string,
    notes?: string,
    scope?: TenantScope
  ): Promise<FrictionCluster | null>;

  // Multi-tenant & Onboarding persistence
  createOnboardingChallenge(challenge: OnboardingChallengeRecord): Promise<void>;
  getOnboardingChallenge(challengeId: string): Promise<OnboardingChallengeRecord | null>;
  findOnboardingChallengeByMagicHash(
    magicTokenHash: string
  ): Promise<OnboardingChallengeRecord | null>;
  updateOnboardingChallenge(challenge: OnboardingChallengeRecord): Promise<void>;
  countRecentChallengesForEmail(email: string, windowMs: number): Promise<number>;

  createTenantAndProject(params: {
    email: string;
    orgName: string;
    projectName: string;
    siteOrigin: string;
    retentionDays: number;
  }): Promise<{ tenant: TenantRecord; project: ProjectRecord }>;
  getProjectById(projectId: string): Promise<ProjectRecord | null>;
  getProjectByWidgetKey(publicWidgetKey: string): Promise<ProjectRecord | null>;
  countFeedbackForProject(projectId: string): Promise<number>;

  // Dashboard Metrics & Project Management (RFC-0007)
  getMetricsOverview(projectId?: string): Promise<MetricsOverview>;
  getMetricsTimeseries(days: number, projectId?: string): Promise<MetricsTimeseriesPoint[]>;
  listProjects(): Promise<ProjectSummary[]>;
  createProject(params: {
    tenantId: string;
    name: string;
    allowedOrigins: string[];
  }): Promise<ProjectRecord>;
  updateProject(
    projectId: string,
    patch: ProjectUpdatePatch
  ): Promise<ProjectRecord | null>;
  getProjectByPublicSlug(slug: string): Promise<ProjectRecord | null>;
  getProjectByIndexNowKey(key: string): Promise<ProjectRecord | null>;
  listPublicDiscoveryProjects(): Promise<ProjectRecord[]>;
  markIndexNowSubmitted(projectId: string, submittedAtIso: string): Promise<void>;

  // Human Auth & Sessions (RFC-0006)
  countUsers(): Promise<number>;
  createUser(user: HumanUserRecord): Promise<void>;
  getUserByEmail(email: string): Promise<HumanUserRecord | null>;
  getUserById(userId: string): Promise<HumanUserRecord | null>;
  createSession(session: HumanSessionRecord): Promise<void>;
  getSessionByTokenHash(tokenHash: string): Promise<HumanSessionRecord | null>;
  deleteSessionByTokenHash(tokenHash: string): Promise<void>;
  createHumanActivation(record: HumanActivationRecord): Promise<void>;
  getHumanActivationByTokenHash(tokenHash: string): Promise<HumanActivationRecord | null>;
  consumeHumanActivation(id: string, consumedAtIso: string): Promise<void>;
}
