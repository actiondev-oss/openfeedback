import type {
  ClusterStatus,
  FeedbackSeverity,
  FrictionCluster,
  StoredFeedbackItem,
  SubmitFeedbackInput,
} from "@openfeedback/mcp-schema";

export interface ListClustersFilter {
  status?: ClusterStatus;
  severity?: FeedbackSeverity;
  limit: number;
  sinceDays: number;
}

export interface StorageAdapter {
  ingestFeedback(input: SubmitFeedbackInput, retentionDays: number): Promise<{
    item: StoredFeedbackItem;
    cluster: FrictionCluster;
  }>;
  listClusters(filter: ListClustersFilter): Promise<FrictionCluster[]>;
  getCluster(clusterId: string): Promise<FrictionCluster | null>;
  getClusterItems(clusterId: string, limit: number): Promise<StoredFeedbackItem[]>;
  updateClusterStatus(
    clusterId: string,
    status: ClusterStatus,
    prOrCommitUrl?: string,
    notes?: string
  ): Promise<FrictionCluster | null>;
}
