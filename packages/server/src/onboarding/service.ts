import type {
  AgentHandoffEnvelope,
  CheckSetupHealthInput,
  StartOnboardingInput,
  VerifyOnboardingInput,
} from "@openfeedback/mcp-schema";
import {
  ACTIVATION_TTL_MS,
  generateActivationToken,
} from "../auth/human-auth.js";
import type { EmailAdapter } from "../email/adapter.js";
import type { StorageAdapter } from "../storage/types.js";

const CHALLENGE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_EMAIL_PER_HOUR = 3;
const MAX_ATTEMPTS = 3;

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateSixDigitOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(arr[0] % 1_000_000).padStart(6, "0");
}

function generateRandomToken(): string {
  const arr = new Uint8Array(24);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface OnboardingServiceConfig {
  storage: StorageAdapter;
  email: EmailAdapter;
  publicBaseUrl: string;
  webAppBaseUrl: string;
  retentionDays: number;
  hashPepper?: string;
}

export class OnboardingService {
  private readonly pepper: string;

  constructor(private readonly cfg: OnboardingServiceConfig) {
    this.pepper = cfg.hashPepper ?? "openfeedback-dev-pepper";
  }

  async startOnboarding(input: StartOnboardingInput): Promise<{
    challengeId?: string;
    expiresAt?: string;
    handoff: AgentHandoffEnvelope;
  }> {
    const recentCount = await this.cfg.storage.countRecentChallengesForEmail(
      input.email,
      60 * 60 * 1000
    );
    if (recentCount >= MAX_EMAIL_PER_HOUR) {
      return {
        handoff: {
          state: "BLOCKED",
          step: "RATE_LIMITED",
          humanAction: {
            title: "Limite de envios atingido",
            why: "Proteção anti-spam: máximo de 3 códigos por hora por e-mail.",
            canAlsoCompleteInChat: false,
            instructions: [
              "Aguarde alguns minutos ou use o código mais recente já enviado para sua caixa de entrada.",
            ],
          },
          agentNextStep: {
            tellHuman:
              "Informe ao usuário que o limite de 3 códigos/hora para esse e-mail foi atingido e pergunte se ele já tem o código mais recente.",
          },
        },
      };
    }

    const challengeId = `chg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const code = generateSixDigitOtp();
    const magicToken = generateRandomToken();
    const codeHash = await sha256Hex(`${this.pepper}:otp:${code}`);
    const magicTokenHash = await sha256Hex(`${this.pepper}:magic:${magicToken}`);
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS).toISOString();

    await this.cfg.storage.createOnboardingChallenge({
      id: challengeId,
      email: input.email.toLowerCase().trim(),
      orgName: input.orgName,
      projectName: input.projectName,
      siteOrigin: input.siteOrigin,
      locale: input.locale,
      codeHash,
      magicTokenHash,
      attempts: 0,
      expiresAt,
      createdAt: nowIso,
    });

    const magicUrl = `${this.cfg.publicBaseUrl}/v1/onboarding/magic/${magicToken}`;
    await this.cfg.email.sendOnboardingVerification({
      to: input.email,
      orgName: input.orgName,
      projectName: input.projectName,
      code,
      magicUrl,
      locale: input.locale,
    });

    const isPt = input.locale === "pt-BR";
    return {
      challengeId,
      expiresAt,
      handoff: {
        state: "NEEDS_HUMAN_ACTION",
        step: "EMAIL_VERIFICATION",
        humanAction: {
          title: isPt ? "Confirme seu e-mail" : "Verify your email",
          why: isPt
            ? "Validamos a titularidade do e-mail antes de provisionar o tenant e emitir a chave do widget."
            : "We verify email ownership before provisioning the tenant and issuing widget credentials.",
          canAlsoCompleteInChat: true,
          actionUrl: `${this.cfg.webAppBaseUrl}/onboarding?challenge=${challengeId}`,
          instructions: isPt
            ? [
                `Abra o e-mail enviado para ${input.email}`,
                "Clique no link mágico OU digite o código de 6 dígitos aqui no chat",
              ]
            : [
                `Open the email sent to ${input.email}`,
                "Click the Magic Link OR reply with the 6-digit code in this chat",
              ],
        },
        agentNextStep: {
          tellHuman: isPt
            ? `Avise o usuário que enviamos um código de 6 dígitos e um link mágico para ${input.email} (válido por 10 min). Peça o código aqui ou para clicar no link e avisar.`
            : `Tell the user we sent a 6-digit code and Magic Link to ${input.email} (valid for 10 minutes). Ask for the code or wait until they click the link.`,
          resumeWithTool: "verify_onboarding",
          requiredArgs: ["challengeId", "code"],
        },
      },
    };
  }

  async consumeMagicToken(magicToken: string): Promise<{
    verified: boolean;
    challengeId?: string;
    tenantId?: string;
    projectId?: string;
    publicWidgetKey?: string;
    error?: string;
  }> {
    const hash = await sha256Hex(`${this.pepper}:magic:${magicToken}`);
    const challenge = await this.cfg.storage.findOnboardingChallengeByMagicHash(hash);
    if (!challenge) return { verified: false, error: "Invalid magic link" };
    if (Date.parse(challenge.expiresAt) <= Date.now()) {
      return { verified: false, error: "Magic link expired" };
    }
    if (challenge.consumedAt && challenge.createdProjectId) {
      const proj = await this.cfg.storage.getProjectById(challenge.createdProjectId);
      return {
        verified: true,
        challengeId: challenge.id,
        tenantId: challenge.createdTenantId,
        projectId: challenge.createdProjectId,
        publicWidgetKey: proj?.publicWidgetKey,
      };
    }

    const { tenant, project } = await this.cfg.storage.createTenantAndProject({
      email: challenge.email,
      orgName: challenge.orgName,
      projectName: challenge.projectName,
      siteOrigin: challenge.siteOrigin,
      retentionDays: this.cfg.retentionDays,
    });

    await this.cfg.storage.updateOnboardingChallenge({
      ...challenge,
      consumedAt: new Date().toISOString(),
      createdTenantId: tenant.id,
      createdProjectId: project.id,
    });

    return {
      verified: true,
      challengeId: challenge.id,
      tenantId: tenant.id,
      projectId: project.id,
      publicWidgetKey: project.publicWidgetKey,
    };
  }

  async verifyOnboarding(input: VerifyOnboardingInput): Promise<{
    verified: boolean;
    tenantId?: string;
    projectId?: string;
    publicWidgetKey?: string;
    widgetSnippet?: string;
    mcpEndpoint?: string;
    panelActivationUrl?: string;
    handoff: AgentHandoffEnvelope;
  }> {
    const challenge = await this.cfg.storage.getOnboardingChallenge(input.challengeId);
    if (!challenge) {
      return {
        verified: false,
        handoff: {
          state: "BLOCKED",
          step: "EMAIL_VERIFICATION",
          agentNextStep: {
            tellHuman: "Challenge não encontrado. Peça para iniciar novamente com start_onboarding.",
            resumeWithTool: "start_onboarding",
          },
        },
      };
    }

    if (Date.parse(challenge.expiresAt) <= Date.now()) {
      return {
        verified: false,
        handoff: {
          state: "BLOCKED",
          step: "EMAIL_VERIFICATION",
          agentNextStep: {
            tellHuman: "O código expirou (10 min). Chame start_onboarding novamente para gerar um novo código.",
            resumeWithTool: "start_onboarding",
          },
        },
      };
    }

    // Already verified via Magic Link? Return provisioned credentials!
    if (challenge.consumedAt && challenge.createdProjectId) {
      const project = await this.cfg.storage.getProjectById(challenge.createdProjectId);
      if (project) {
        return this.buildProvisionedResponse(challenge.createdTenantId!, project, challenge.locale);
      }
    }

    if (!input.code) {
      return {
        verified: false,
        handoff: {
          state: "NEEDS_HUMAN_ACTION",
          step: "EMAIL_VERIFICATION",
          humanAction: {
            title: "Aguardando confirmação do e-mail",
            why: "O Magic Link ainda não foi clicado e nenhum código de 6 dígitos foi informado.",
            canAlsoCompleteInChat: true,
            instructions: [
              `Confirme o e-mail enviado para ${challenge.email} clicando no link ou informando o código de 6 dígitos.`,
            ],
          },
          agentNextStep: {
            tellHuman: `Pergunte ao usuário qual é o código de 6 dígitos enviado para ${challenge.email} (ou se ele já clicou no link).`,
            resumeWithTool: "verify_onboarding",
            requiredArgs: ["challengeId", "code"],
          },
        },
      };
    }

    if (challenge.attempts >= MAX_ATTEMPTS) {
      return {
        verified: false,
        handoff: {
          state: "BLOCKED",
          step: "EMAIL_VERIFICATION",
          agentNextStep: {
            tellHuman: "Máximo de 3 tentativas atingido. Solicite um novo código chamando start_onboarding.",
            resumeWithTool: "start_onboarding",
          },
        },
      };
    }

    const expectedHash = await sha256Hex(`${this.pepper}:otp:${input.code}`);
    if (expectedHash !== challenge.codeHash) {
      const nextAttempts = challenge.attempts + 1;
      await this.cfg.storage.updateOnboardingChallenge({
        ...challenge,
        attempts: nextAttempts,
      });
      return {
        verified: false,
        handoff: {
          state: "NEEDS_HUMAN_ACTION",
          step: "EMAIL_VERIFICATION",
          humanAction: {
            title: "Código inválido",
            why: `Restam ${MAX_ATTEMPTS - nextAttempts} tentativa(s) antes de precisar solicitar um novo código.`,
            canAlsoCompleteInChat: true,
            instructions: ["Verifique os 6 dígitos no e-mail e tente novamente."],
          },
          agentNextStep: {
            tellHuman: `Avise que o código não conferiu (restam ${MAX_ATTEMPTS - nextAttempts} tentativas) e peça para confirmar os 6 dígitos.`,
            resumeWithTool: "verify_onboarding",
            requiredArgs: ["challengeId", "code"],
          },
        },
      };
    }

    const { tenant, project } = await this.cfg.storage.createTenantAndProject({
      email: challenge.email,
      orgName: challenge.orgName,
      projectName: challenge.projectName,
      siteOrigin: challenge.siteOrigin,
      retentionDays: this.cfg.retentionDays,
    });

    await this.cfg.storage.updateOnboardingChallenge({
      ...challenge,
      consumedAt: new Date().toISOString(),
      createdTenantId: tenant.id,
      createdProjectId: project.id,
    });

    const { token: activationToken, tokenHash: activationHash } = generateActivationToken();
    await this.cfg.storage.createHumanActivation({
      id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      email: challenge.email,
      orgName: challenge.orgName,
      tenantId: tenant.id,
      tokenHash: activationHash,
      expiresAt: new Date(Date.now() + ACTIVATION_TTL_MS).toISOString(),
      createdAt: new Date().toISOString(),
    });
    const panelActivationUrl = `${this.cfg.webAppBaseUrl}/activate?token=${encodeURIComponent(activationToken)}`;

    return this.buildProvisionedResponse(
      tenant.id,
      project,
      challenge.locale,
      panelActivationUrl
    );
  }

  private buildProvisionedResponse(
    tenantId: string,
    project: { id: string; publicWidgetKey: string; allowedOrigins: string[] },
    locale: "pt-BR" | "en-US",
    panelActivationUrl?: string
  ) {
    const widgetEndpoint = `${this.cfg.publicBaseUrl}/v1/feedback`;
    const widgetSnippet = `<open-feedback endpoint="${widgetEndpoint}" project-key="${project.publicWidgetKey}"></open-feedback>`;
    const oauthConsentUrl = `${this.cfg.webAppBaseUrl}/oauth/authorize?tenant=${tenantId}&project=${project.id}`;
    const isPt = locale === "pt-BR";

    return {
      verified: true,
      tenantId,
      projectId: project.id,
      publicWidgetKey: project.publicWidgetKey,
      widgetSnippet,
      mcpEndpoint: `${this.cfg.publicBaseUrl}/mcp`,
      ...(panelActivationUrl ? { panelActivationUrl } : {}),
      handoff: {
        state: "NEEDS_HUMAN_ACTION" as const,
        step: "OAUTH_CONSENT" as const,
        humanAction: {
          title: isPt
            ? "Autorize o conector OAuth 2.1 no navegador"
            : "Authorize the OAuth 2.1 connector in your browser",
          why: isPt
            ? "A chave pública do widget já está pronta para instalar no código, mas o token de leitura/gestão MCP é emitido fora do chat para nunca vazar segredos no histórico do LLM."
            : "The public widget key is ready to embed, while admin/read MCP credentials are authorized out-of-band so secrets never enter LLM chat history.",
          canAlsoCompleteInChat: false,
          actionUrl: oauthConsentUrl,
          instructions: isPt
            ? [
                "Se estiver em um agente de código, deixe o agente instalar o snippet <open-feedback> no seu projeto.",
                `Para conectar leitura de clusters e Meta Muse/WhatsApp, autorize em: ${oauthConsentUrl}`,
              ]
            : [
                "If using a coding agent, let it install the <open-feedback> snippet in your codebase.",
                `To enable cluster reading and Meta Muse/WhatsApp, authorize at: ${oauthConsentUrl}`,
              ],
        },
        agentNextStep: {
          tellHuman: isPt
            ? "Tenant e projeto criados! Instale o widgetSnippet no código do usuário (se aplicável), envie um evento de teste e chame check_setup_health. Passe também a actionUrl para o usuário autorizar o OAuth 2.1."
            : "Tenant and project provisioned! Install widgetSnippet in the user's app (if applicable), send a test event, and call check_setup_health. Share actionUrl for OAuth 2.1 consent.",
          resumeWithTool: "check_setup_health",
          requiredArgs: ["projectId"],
        },
      },
    };
  }

  async checkSetupHealth(input: CheckSetupHealthInput): Promise<{
    healthy: boolean;
    projectId: string;
    feedbackCount: number;
    allowedOrigins?: string[];
    handoff: AgentHandoffEnvelope;
  }> {
    const project = await this.cfg.storage.getProjectById(input.projectId);
    if (!project) {
      return {
        healthy: false,
        projectId: input.projectId,
        feedbackCount: 0,
        handoff: {
          state: "BLOCKED",
          step: "FIRST_EVENT_PENDING",
          agentNextStep: {
            tellHuman: "Projeto não encontrado. Confirme o projectId retornado pelo verify_onboarding.",
          },
        },
      };
    }

    const count = await this.cfg.storage.countFeedbackForProject(project.id);
    if (count > 0) {
      return {
        healthy: true,
        projectId: project.id,
        feedbackCount: count,
        allowedOrigins: project.allowedOrigins,
        handoff: {
          state: "VERIFIED",
          step: "SETUP_COMPLETE",
          agentNextStep: {
            tellHuman: `Setup 100% verificado! O projeto ${project.name} já recebeu ${count} evento(s) de feedback com PII scrubbing ativo.`,
          },
        },
      };
    }

    return {
      healthy: false,
      projectId: project.id,
      feedbackCount: 0,
      allowedOrigins: project.allowedOrigins,
      handoff: {
        state: "NEEDS_HUMAN_ACTION",
        step: "FIRST_EVENT_PENDING",
        humanAction: {
          title: "Envie o primeiro feedback de teste",
          why: "Ainda não recebemos nenhum evento em POST /v1/feedback para este projeto.",
          canAlsoCompleteInChat: false,
          instructions: [
            `Abra seu site (${project.allowedOrigins.join(", ")}) com o widget instalado`,
            "Clique no botão FEEDBACK e envie um relato de teste (ou faça um POST /v1/feedback com o header X-OpenFeedback-Key)",
          ],
        },
        agentNextStep: {
          tellHuman:
            "Ainda não chegou nenhum evento de teste. Oriente o usuário a enviar 1 feedback pelo widget (ou dispare um teste via API) e chame check_setup_health novamente.",
          resumeWithTool: "check_setup_health",
          requiredArgs: ["projectId"],
        },
      },
    };
  }
}
