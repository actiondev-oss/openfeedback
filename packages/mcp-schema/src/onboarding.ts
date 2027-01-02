import { z } from "zod";

export const AgentHandoffStateSchema = z.enum([
  "READY",
  "NEEDS_HUMAN_ACTION",
  "VERIFIED",
  "BLOCKED",
]);

export const AgentHandoffStepSchema = z.enum([
  "EMAIL_VERIFICATION",
  "OAUTH_CONSENT",
  "FIRST_EVENT_PENDING",
  "WHATSAPP_APPROVAL_REQUIRED",
  "IDENTITY_CONSENT_REQUIRED",
  "SENSITIVE_IDENTITY_CONFIRMATION",
  "RATE_LIMITED",
  "SETUP_COMPLETE",
]);

export const AgentHandoffEnvelopeSchema = z.object({
  state: AgentHandoffStateSchema,
  step: AgentHandoffStepSchema,
  humanAction: z
    .object({
      title: z.string(),
      why: z.string(),
      canAlsoCompleteInChat: z.boolean().default(false),
      actionUrl: z.string().url().optional(),
      instructions: z.array(z.string()).min(1),
    })
    .optional(),
  agentNextStep: z.object({
    tellHuman: z.string(),
    resumeWithTool: z.string().optional(),
    requiredArgs: z.array(z.string()).optional(),
  }),
});

export type AgentHandoffEnvelope = z.infer<typeof AgentHandoffEnvelopeSchema>;

// Onboarding Bootstrap Tools (POST /mcp/onboarding + symmetric REST /v1/onboarding/*)
export const StartOnboardingInputSchema = z.object({
  email: z.string().email().max(254),
  orgName: z.string().min(2).max(120),
  projectName: z.string().min(2).max(120),
  siteOrigin: z.string().url().max(300).describe("Allowed origin for the Web Widget, e.g. https://myapp.com"),
  locale: z.enum(["pt-BR", "en-US"]).default("pt-BR"),
});

export const VerifyOnboardingInputSchema = z.object({
  challengeId: z.string().min(1),
  code: z
    .string()
    .regex(/^\d{6}$/, "Verification code must be 6 digits")
    .optional()
    .describe("6-digit OTP sent to email. Omit if the user already clicked the Magic Link."),
});

export const CheckSetupHealthInputSchema = z.object({
  projectId: z.string().min(1),
  publicWidgetKey: z.string().min(1).optional(),
});

export type StartOnboardingInput = z.infer<typeof StartOnboardingInputSchema>;
export type VerifyOnboardingInput = z.infer<typeof VerifyOnboardingInputSchema>;
export type CheckSetupHealthInput = z.infer<typeof CheckSetupHealthInputSchema>;

export interface TenantRecord {
  id: string;
  slug: string;
  name: string;
  plan: "free" | "pro" | "team";
  retentionDays: number;
  createdAt: string;
}

export interface ProjectRecord {
  id: string;
  tenantId: string;
  name: string;
  allowedOrigins: string[];
  publicWidgetKey: string;
  createdAt: string;
  publicSlug?: string;
  publicDiscoveryEnabled?: boolean;
  publicIntakeMcpEnabled?: boolean;
  publicDescription?: string;
  websiteUrl?: string;
  indexNowEnabled?: boolean;
  indexNowKey?: string;
  indexNowLastSubmittedAt?: string;
}

export interface OnboardingChallengeRecord {
  id: string;
  email: string;
  orgName: string;
  projectName: string;
  siteOrigin: string;
  locale: "pt-BR" | "en-US";
  codeHash: string;
  magicTokenHash: string;
  attempts: number;
  expiresAt: string;
  consumedAt?: string;
  createdTenantId?: string;
  createdProjectId?: string;
  createdAt: string;
}

export const MCP_ONBOARDING_TOOL_DEFINITIONS = [
  {
    name: "start_onboarding",
    description:
      "Start multi-tenant self-setup from inside any AI agent. Sends a 6-digit OTP and Magic Link to verify email ownership and returns an explicit AgentHandoffEnvelope explaining what the human needs to do next.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    inputSchema: {
      type: "object",
      required: ["email", "orgName", "projectName", "siteOrigin"],
      properties: {
        email: { type: "string", format: "email" },
        orgName: { type: "string" },
        projectName: { type: "string" },
        siteOrigin: { type: "string", format: "uri" },
        locale: { type: "string", enum: ["pt-BR", "en-US"], default: "pt-BR" },
      },
    },
  },
  {
    name: "verify_onboarding",
    description:
      "Complete email verification using the 6-digit OTP (or check if the Magic Link was clicked), provision the tenant and project, and return the ready-to-install widget snippet plus OAuth 2.1 consent handoff URL.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    inputSchema: {
      type: "object",
      required: ["challengeId"],
      properties: {
        challengeId: { type: "string" },
        code: { type: "string", pattern: "^\\d{6}$", description: "6-digit code from email (omit if user clicked Magic Link)" },
      },
    },
  },
  {
    name: "check_setup_health",
    description:
      "Verify whether the newly provisioned project has already received its first feedback event, returning VERIFIED or an explicit AgentHandoffEnvelope with exact troubleshooting steps.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    inputSchema: {
      type: "object",
      required: ["projectId"],
      properties: {
        projectId: { type: "string" },
        publicWidgetKey: { type: "string" },
      },
    },
  },
] as const;
