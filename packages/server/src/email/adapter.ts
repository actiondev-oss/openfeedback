export interface OnboardingEmailMessage {
  to: string;
  orgName: string;
  projectName: string;
  code: string;
  magicUrl: string;
  locale: "pt-BR" | "en-US";
}

export interface EmailAdapter {
  sendOnboardingVerification(msg: OnboardingEmailMessage): Promise<void>;
}

/**
 * Local development & testing adapter — logs OTP + Magic Link cleanly without external credentials.
 */
export class ConsoleEmailAdapter implements EmailAdapter {
  public readonly sent: OnboardingEmailMessage[] = [];

  async sendOnboardingVerification(msg: OnboardingEmailMessage): Promise<void> {
    this.sent.push(msg);
    if (process.env.NODE_ENV !== "test") {
      console.log(
        `[OpenFeedback Email] to=${msg.to} org="${msg.orgName}" code=${msg.code} magicUrl=${msg.magicUrl}`
      );
    }
  }
}

/**
 * Zero-SDK Resend HTTP adapter (Web Standards fetch — works on Cloudflare Workers, Vercel, AWS, Node).
 */
export class ResendEmailAdapter implements EmailAdapter {
  constructor(
    private readonly apiKey: string,
    private readonly fromAddress = "OpenFeedback <onboarding@actiondev.com.br>"
  ) {}

  async sendOnboardingVerification(msg: OnboardingEmailMessage): Promise<void> {
    const isPt = msg.locale === "pt-BR";
    const subject = isPt
      ? `Seu código OpenFeedback: ${msg.code}`
      : `Your OpenFeedback verification code: ${msg.code}`;
    const text = isPt
      ? `Olá!\n\nUse o código ${msg.code} no seu agente (ou clique no link abaixo) para concluir o setup de ${msg.orgName} / ${msg.projectName}:\n${msg.magicUrl}\n\nEste código expira em 10 minutos.`
      : `Hi!\n\nUse code ${msg.code} in your agent (or click the link below) to finish setting up ${msg.orgName} / ${msg.projectName}:\n${msg.magicUrl}\n\nThis code expires in 10 minutes.`;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: this.fromAddress,
        to: [msg.to],
        subject,
        text,
      }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Resend API error (${res.status}): ${detail}`);
    }
  }
}
