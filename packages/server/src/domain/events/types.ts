import type {
  ClusterStatus,
  FeedbackCategory,
  FeedbackChannel,
  FeedbackSeverity,
  IdentityMode,
  StoredFeedbackItem,
} from "@openfeedback/mcp-schema";

export interface FeedbackIngestedEvent {
  type: "FeedbackIngested";
  occurredAt: string;
  payload: {
    tenantId: string;
    projectId: string;
    feedbackId: string;
    clusterId: string;
    channel: FeedbackChannel;
    category: FeedbackCategory;
    severity: FeedbackSeverity;
    identityMode: IdentityMode;
    sensitivity: NonNullable<StoredFeedbackItem["sensitivity"]>;
    piiRedactedCount: number;
    quarantined: boolean;
  };
}

export interface ComplianceReportDetectedEvent {
  type: "ComplianceReportDetected";
  occurredAt: string;
  payload: {
    tenantId: string;
    projectId: string;
    feedbackId: string;
    clusterId: string;
    identityMode: IdentityMode;
  };
}

export interface ClusterResolvedEvent {
  type: "ClusterResolved";
  occurredAt: string;
  payload: {
    tenantId: string;
    projectId: string;
    clusterId: string;
    status: ClusterStatus;
    prOrCommitUrl?: string;
  };
}

export interface TenantProvisionedEvent {
  type: "TenantProvisioned";
  occurredAt: string;
  payload: {
    tenantId: string;
    projectId: string;
    source: "first_boot_setup" | "agent_onboarding";
  };
}

export interface ProjectCreatedEvent {
  type: "ProjectCreated";
  occurredAt: string;
  payload: {
    tenantId: string;
    projectId: string;
    name: string;
  };
}

export type DomainEvent =
  | FeedbackIngestedEvent
  | ComplianceReportDetectedEvent
  | ClusterResolvedEvent
  | TenantProvisionedEvent
  | ProjectCreatedEvent;

export type DomainEventType = DomainEvent["type"];

export type DomainEventOf<T extends DomainEventType> = Extract<DomainEvent, { type: T }>;
