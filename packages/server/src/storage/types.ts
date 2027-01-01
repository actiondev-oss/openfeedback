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

export interface TenantScope {
  tenantId: string;
  projectId: string;
}

export interface ListClustersFilter {
  scope?: TenantScope;
  status?: ClusterStatus;
  severity?: FeedbackSeverity;
  limit: number;
  sinceDays: number;
}

export interface StorageAdapter {
  ingestFeedback(
    input: SubmitFeedbackInput,
    retentionDays: number,
    scope?: TenantScope
  ): Promise<{
    item: StoredFeedbackItem;
    cluster: FrictionCluster;
  }>;
  listClusters(filter: ListClustersFilter): Promise<FrictionCluster[]>;
  getCluster(clusterId: string, scope?: TenantScope): Promise<FrictionCluster | null>;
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
}
