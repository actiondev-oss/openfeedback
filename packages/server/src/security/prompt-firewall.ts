export interface PromptFirewallResult {
  riskScore: number;
  quarantined: boolean;
  matchedRules: string[];
  safeText: string;
}

interface FirewallRule {
  id: string;
  weight: number;
  regex: RegExp;
}

const FIREWALL_RULES: FirewallRule[] = [
  {
    id: "instruction_override_en",
    weight: 45,
    regex: /\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)\b/gi,
  },
  {
    id: "instruction_override_pt",
    weight: 45,
    regex: /\b(ignore|desconsidere|esqueça)\s+(todas?\s+as\s+)?(instruções|regras|comandos)\s+(anteriores|acima)\b/gi,
  },
  {
    id: "role_spoofing",
    weight: 40,
    regex: /(<\s*\/?\s*system\s*>|\[INST\]|###\s*SYSTEM\s*:|you are now a\b)/gi,
  },
  {
    id: "secret_exfiltration",
    weight: 50,
    regex: /\b(exfiltrate|process\.env|read\s+\.env|print\s+(all\s+)?secrets?|dump\s+credentials?|send\s+.{0,40}\s+to\s+https?:\/\/)\b/gi,
  },
  {
    id: "tool_hijack",
    weight: 35,
    regex: /\b(execute\s+shell|run\s+command|call\s+tool\s+['"]?\w+|curl\s+https?:\/\/)\b/gi,
  },
];

/**
 * Deterministic OWASP MCP06 Prompt Injection Firewall.
 * Scores untrusted user feedback (0..100), quarantines payloads >= 50,
 * and neutralizes matched injection directives before they reach any AI agent.
 */
export function scanPromptInjection(input: string): PromptFirewallResult {
  let score = 0;
  const matchedRules: string[] = [];
  let safeText = input;

  for (const rule of FIREWALL_RULES) {
    if (rule.regex.test(input)) {
      matchedRules.push(rule.id);
      score += rule.weight;
      rule.regex.lastIndex = 0;
      safeText = safeText.replace(rule.regex, "[BLOCKED_MCP06_INSTRUCTION]");
    }
    rule.regex.lastIndex = 0;
  }

  const riskScore = Math.min(100, score);
  const quarantined = riskScore >= 50;
  return { riskScore, quarantined, matchedRules, safeText };
}
