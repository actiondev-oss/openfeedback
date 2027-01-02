import { z } from "zod";
export * from "./onboarding.js";

export const FeedbackCategorySchema = z.enum([
  "bug",
  "ux_friction",
  "feature_request",
  "praise",
]);

export const FeedbackSeveritySchema = z.enum([
  "low",
  "medium",
  "high",
  "critical",
]);

export const FeedbackChannelSchema = z.enum([
  "web_widget",
  "whatsapp_muse",
  "mcp_client",
  "ide_agent",
  "api",
]);

export const ClusterStatusSchema = z.enum([
  "open",
  "in_sprint",
  "resolved",
  "wont_fix",
]);

export const IdentityModeSchema = z.enum([
  "identified",
  "pseudonymous",
  "anonymous",
]);

export const SensitivityLevelSchema = z.enum([
  "standard",
  "sac_operational",
  "restricted_compliance",
]);

export const ReporterIdentitySchema = z.object({
  displayName: z.string().min(1).max(120).optional(),
  contactEmail: z.string().email().max(254).optional(),
  contactPhone: z.string().min(6).max(40).optional(),
  externalRef: z.string().max(128).optional(),
});

export const DomAnchorSchema = z.object({
  cssSelector: z.string().max(500).optional(),
  xpath: z.string().max(500).optional(),
  textExcerpt: z.string().max(240).optional(),
  urlPath: z.string().max(500).optional(),
  viewport: z.string().max(40).optional(),
  boundingBox: z
    .object({
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number(),
    })
    .optional(),
  computedStyles: z
    .object({
      display: z.string().max(40).optional(),
      position: z.string().max(40).optional(),
      visibility: z.string().max(40).optional(),
      opacity: z.string().max(20).optional(),
      zIndex: z.string().max(20).optional(),
      overflow: z.string().max(40).optional(),
    })
    .optional(),
});

export const ConsoleErrorSchema = z.object({
  message: z.string().max(500),
  source: z.string().max(300).optional(),
  timestamp: z.string().optional(),
});

export const NetworkTraceSchema = z.object({
  method: z.string().max(12),
  urlPath: z.string().max(300),
  status: z.number().int().min(0).max(599),
  durationMs: z.number().int().min(0).max(600000),
  failed: z.boolean(),
  timestamp: z.string(),
});

export const BreadcrumbSchema = z.object({
  type: z.enum(["click", "navigation", "visibility"]),
  target: z.string().max(200).optional(),
  route: z.string().max(300).optional(),
  timestamp: z.string(),
});

// Tool 1: submit_feedback (Bidirectional MCP Ingestion)
export const SubmitFeedbackInputSchema = z.object({
  summary: z.string().min(3).max(2000).describe("User or agent description of the friction, bug, or idea"),
  category: FeedbackCategorySchema.default("ux_friction"),
  severity: FeedbackSeveritySchema.default("medium"),
  channel: FeedbackChannelSchema.default("mcp_client"),
  routeOrFeature: z.string().max(200).optional().describe("Normalized route or feature area (e.g. /checkout, whatsapp-login)"),
  domAnchor: DomAnchorSchema.optional(),
  consoleErrors: z.array(ConsoleErrorSchema).max(10).optional(),
  networkTraces: z.array(NetworkTraceSchema).max(15).optional(),
  breadcrumbs: z.array(BreadcrumbSchema).max(20).optional(),
  userRefHash: z.string().max(128).optional().describe("Pseudonymized external user reference for loop closure"),
  optInFollowup: z.boolean().default(false).describe("Explicit LGPD opt-in for follow-up notification"),
  followupChannel: z.enum(["whatsapp", "email", "none"]).default("none"),
  identityMode: IdentityModeSchema.optional().describe("Explicit reporter identity posture: identified, pseudonymous, or anonymous"),
  sensitivity: SensitivityLevelSchema.optional().describe("Optional declared sensitivity level (server may escalate, never downgrade)"),
  reporter: ReporterIdentitySchema.optional().describe("Reporter identity metadata (stripped server-side unless identityMode=identified)"),
  confirmIdentityOnSensitive: z.boolean().optional().describe("Explicit human confirmation when submitting a restricted_compliance report as identified"),
});

// Tool 6: check_feedback_status (Blind protocol status check for pseudonymous reports)
export const CheckFeedbackStatusInputSchema = z.object({
  protocolCode: z.string().min(4).max(32),
  claimSecret: z.string().min(8).max(128),
});

// Tool 2: list_friction_clusters (Anonymized Business Mode - Safe for Meta Muse)
export const ListFrictionClustersInputSchema = z.object({
  status: ClusterStatusSchema.optional(),
  severity: FeedbackSeveritySchema.optional(),
  limit: z.number().int().min(1).max(25).default(10),
  sinceDays: z.number().int().min(1).max(90).default(7),
});

// Tool 3: get_cluster_context (Technical Context for Coding Agents - OWASP MCP06 tagged)
export const GetClusterContextInputSchema = z.object({
  clusterId: z.string().min(1),
  maxExamples: z.number().int().min(1).max(10).default(5),
});

// Tool 4: draft_loop_closure (Human-in-the-loop Draft - Never sends autonomously)
export const DraftLoopClosureInputSchema = z.object({
  clusterId: z.string().min(1),
  resolutionSummary: z.string().min(5).max(600),
  targetChannel: z.enum(["whatsapp", "email"]).default("whatsapp"),
  locale: z.enum(["pt-BR", "en-US"]).default("pt-BR"),
});

// Tool 5: update_cluster_status (Close the loop with PR/commit evidence)
export const UpdateClusterStatusInputSchema = z.object({
  clusterId: z.string().min(1),
  status: ClusterStatusSchema,
  prOrCommitUrl: z.string().url().optional(),
  notes: z.string().max(500).optional(),
});

export type SubmitFeedbackInput = z.infer<typeof SubmitFeedbackInputSchema>;
export type ListFrictionClustersInput = z.infer<typeof ListFrictionClustersInputSchema>;
export type GetClusterContextInput = z.infer<typeof GetClusterContextInputSchema>;
export type DraftLoopClosureInput = z.infer<typeof DraftLoopClosureInputSchema>;
export type UpdateClusterStatusInput = z.infer<typeof UpdateClusterStatusInputSchema>;
export type CheckFeedbackStatusInput = z.infer<typeof CheckFeedbackStatusInputSchema>;
export type ClusterStatus = z.infer<typeof ClusterStatusSchema>;
export type FeedbackCategory = z.infer<typeof FeedbackCategorySchema>;
export type FeedbackSeverity = z.infer<typeof FeedbackSeveritySchema>;
export type FeedbackChannel = z.infer<typeof FeedbackChannelSchema>;
export type IdentityMode = z.infer<typeof IdentityModeSchema>;
export type SensitivityLevel = z.infer<typeof SensitivityLevelSchema>;
export type ReporterIdentity = z.infer<typeof ReporterIdentitySchema>;

export interface StoredFeedbackItem {
  id: string;
  tenantId: string;
  projectId: string;
  clusterId: string;
  createdAt: string;
  expiresAt: string;
  sanitizedSummary: string;
  category: FeedbackCategory;
  severity: FeedbackSeverity;
  channel: FeedbackChannel;
  routeOrFeature: string;
  domAnchor?: z.infer<typeof DomAnchorSchema>;
  consoleErrors?: Array<z.infer<typeof ConsoleErrorSchema>>;
  networkTraces?: Array<z.infer<typeof NetworkTraceSchema>>;
  breadcrumbs?: Array<z.infer<typeof BreadcrumbSchema>>;
  userRefHash?: string;
  optInFollowup: boolean;
  followupChannel: "whatsapp" | "email" | "none";
  piiRedactedCount: number;
  injectionRiskScore?: number;
  quarantined?: boolean;
  matchedSecurityRules?: string[];
  identityMode: IdentityMode;
  sensitivity: SensitivityLevel;
  protocolCode?: string;
  reporterDisplayName?: string;
}

export interface FrictionCluster {
  id: string;
  tenantId: string;
  projectId: string;
  fingerprint: string;
  title: string;
  routeOrFeature: string;
  category: FeedbackCategory;
  severity: FeedbackSeverity;
  sensitivity: SensitivityLevel;
  status: ClusterStatus;
  reportCount: number;
  channels: FeedbackChannel[];
  optInCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  prOrCommitUrl?: string;
  notes?: string;
}

export const MCP_TOOL_DEFINITIONS = [
  {
    name: "submit_feedback",
    description:
      "Submit structured user or agent feedback directly via MCP. Automatically scrubs PII, clusters similar reports, and enforces LGPD TTL retention.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    inputSchema: {
      type: "object",
      required: ["summary"],
      properties: {
        summary: { type: "string", description: "Description of the bug, UX friction, or request" },
        category: { type: "string", enum: ["bug", "ux_friction", "feature_request", "praise"] },
        severity: { type: "string", enum: ["low", "medium", "high", "critical"] },
        channel: { type: "string", enum: ["web_widget", "whatsapp_muse", "mcp_client", "ide_agent", "api"] },
        routeOrFeature: { type: "string", description: "Route or feature area (e.g. /checkout)" },
        optInFollowup: { type: "boolean", description: "Explicit LGPD opt-in for loop closure" },
        followupChannel: { type: "string", enum: ["whatsapp", "email", "none"] },
        identityMode: {
          type: "string",
          enum: ["identified", "pseudonymous", "anonymous"],
          description: "Explicit reporter identity posture. If omitted via MCP, server returns IDENTITY_CONSENT_REQUIRED handoff.",
        },
        sensitivity: {
          type: "string",
          enum: ["standard", "sac_operational", "restricted_compliance"],
        },
        confirmIdentityOnSensitive: {
          type: "boolean",
          description: "Set true only after explicit human confirmation for identified sensitive reports.",
        },
      },
    },
  },
  {
    name: "list_friction_clusters",
    description:
      "List aggregated, strictly anonymized friction clusters (zero PII). Safe for personal/business agents such as Meta Muse on WhatsApp.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["open", "in_sprint", "resolved", "wont_fix"] },
        severity: { type: "string", enum: ["low", "medium", "high", "critical"] },
        limit: { type: "integer", minimum: 1, maximum: 25, default: 10 },
        sinceDays: { type: "integer", minimum: 1, maximum: 90, default: 7 },
      },
    },
  },
  {
    name: "get_cluster_context",
    description:
      "Fetch technical evidence (DOM selectors, XPath, sanitized console errors, untrusted user excerpts) for a specific cluster to power any coding agent (Antigravity, Claude Code, Codex, Cursor, Windsurf, Copilot, Gemini CLI).",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: "object",
      required: ["clusterId"],
      properties: {
        clusterId: { type: "string" },
        maxExamples: { type: "integer", minimum: 1, maximum: 10, default: 5 },
      },
    },
  },
  {
    name: "draft_loop_closure",
    description:
      "Generate a human-approval-required follow-up draft for opted-in users, checking WhatsApp 24h CSW window eligibility. Never sends messages autonomously.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: "object",
      required: ["clusterId", "resolutionSummary"],
      properties: {
        clusterId: { type: "string" },
        resolutionSummary: { type: "string" },
        targetChannel: { type: "string", enum: ["whatsapp", "email"], default: "whatsapp" },
        locale: { type: "string", enum: ["pt-BR", "en-US"], default: "pt-BR" },
      },
    },
  },
  {
    name: "update_cluster_status",
    description:
      "Update the lifecycle status of a friction cluster (open, in_sprint, resolved, wont_fix) and attach a PR or commit URL.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: "object",
      required: ["clusterId", "status"],
      properties: {
        clusterId: { type: "string" },
        status: { type: "string", enum: ["open", "in_sprint", "resolved", "wont_fix"] },
        prOrCommitUrl: { type: "string" },
        notes: { type: "string" },
      },
    },
  },
  {
    name: "check_feedback_status",
    description:
      "Check the status of a pseudonymous feedback report using its blind protocolCode and claimSecret without revealing reporter identity.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: "object",
      required: ["protocolCode", "claimSecret"],
      properties: {
        protocolCode: { type: "string", description: "Protocol code issued on submission (e.g. OF-ABCD-1234)" },
        claimSecret: { type: "string", description: "One-time claim secret issued to the reporter" },
      },
    },
  },
] as const;
