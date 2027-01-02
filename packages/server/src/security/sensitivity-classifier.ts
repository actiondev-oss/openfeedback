import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { SensitivityLevel } from "@openfeedback/mcp-schema";

const SENSITIVITY_RANK: Record<SensitivityLevel, number> = {
  standard: 0,
  sac_operational: 1,
  restricted_compliance: 2,
};

const COMPLIANCE_PATTERNS: RegExp[] = [
  /\b(ass[eé]dio|harassment|sexual\s+misconduct|abuso\s+moral|abuso\s+sexual|discrimina[cç][aã]o|racism[oa]?|xenofobia)\b/i,
  /\b(fraude|fraud|suborno|bribery|corrup[cç][aã]o|corruption|desvio\s+de\s+verba|lavagem\s+de\s+dinheiro)\b/i,
  /\b(retalia[cç][aã]o|retaliation|amea[cç]a|threat|viol[eê]ncia|violence|canal\s+de\s+[eé]tica|whistleblow\w*|den[uú]ncia\s+an[oô]nima)\b/i,
  /\b(misconduct|compliance\s+violation|ethical\s+breach|data\s+breach|vazamento\s+de\s+dados)\b/i,
];

const SAC_PATTERNS: RegExp[] = [
  /\b(reembolso|refund|estorno|chargeback|cobran[cç]a\s+indevida|nota\s+fiscal|invoice|fatura)\b/i,
  /\b(pedido\s+atrasado|order\s+delay\w*|entrega\s+n[aã]o\s+chegou|cancelar\s+assinatura|cancel\s+subscription)\b/i,
  /\b(sac|chamado\s+de\s+suporte|support\s+ticket|atendimento\s+ao\s+cliente|reclama[cç][aã]o\s+de\s+atendimento)\b/i,
];

export interface SensitivityClassification {
  sensitivity: SensitivityLevel;
  escalated: boolean;
  matchedCategory: "compliance" | "sac" | "none";
}

/**
 * Deterministic EN/PT sensitivity classifier (RFC-0002).
 * Escalate-only: never downgrades a higher sensitivity explicitly declared by the caller.
 */
export function classifySensitivity(
  summary: string,
  declared?: SensitivityLevel
): SensitivityClassification {
  let detected: SensitivityLevel = "standard";
  let matchedCategory: "compliance" | "sac" | "none" = "none";

  if (COMPLIANCE_PATTERNS.some((rx) => rx.test(summary))) {
    detected = "restricted_compliance";
    matchedCategory = "compliance";
  } else if (SAC_PATTERNS.some((rx) => rx.test(summary))) {
    detected = "sac_operational";
    matchedCategory = "sac";
  }

  const base = declared ?? "standard";
  const finalSensitivity =
    SENSITIVITY_RANK[detected] > SENSITIVITY_RANK[base] ? detected : base;

  return {
    sensitivity: finalSensitivity,
    escalated: SENSITIVITY_RANK[finalSensitivity] > SENSITIVITY_RANK[base],
    matchedCategory,
  };
}

export function maxSensitivity(a: SensitivityLevel, b: SensitivityLevel): SensitivityLevel {
  return SENSITIVITY_RANK[a] >= SENSITIVITY_RANK[b] ? a : b;
}

export function generateBlindProtocol(): {
  protocolCode: string;
  claimSecret: string;
  claimSecretHash: string;
} {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  let raw = "";
  for (let i = 0; i < 8; i += 1) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  const protocolCode = `OF-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
  const claimSecret = `of_sec_${randomBytes(18).toString("base64url")}`;
  const claimSecretHash = hashClaimSecret(claimSecret);
  return { protocolCode, claimSecret, claimSecretHash };
}

export function hashClaimSecret(claimSecret: string): string {
  return createHash("sha256").update(claimSecret).digest("hex");
}

export function verifyClaimSecretHash(claimSecret: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashClaimSecret(claimSecret), "utf8");
  const expected = Buffer.from(expectedHash, "utf8");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
