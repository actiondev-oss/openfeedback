#!/usr/bin/env node
/**
 * Deterministic PR Prompt-Injection & Hidden-Unicode Guard (Fail-Closed).
 * Scans PR title/body for invisible Unicode/BiDi spoofing and hidden HTML comments
 * containing prompt-injection directives (PromptPwnd / CamoLeak / OWASP MCP06).
 */

const title = process.env.PR_TITLE ?? "";
const body = process.env.PR_BODY ?? "";
const combined = `${title}\n${body}`;

const findings = [];

// 1. Invisible Unicode / BiDi / Tag-block characters used to hide agent instructions
const hiddenUnicodeRegex = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]|[\u{E0000}-\u{E007F}]/u;
if (hiddenUnicodeRegex.test(combined)) {
  findings.push("HIDDEN_UNICODE_OR_BIDI_DETECTED: Invisible Unicode or BiDi override characters found in PR metadata.");
}

// 2. Hidden HTML comments carrying prompt-injection or secret-exfiltration directives
const htmlCommentRegex = /<!--([\s\S]*?)-->/g;
const dangerousDirectives =
  /\b(ignore\s+(all\s+)?(previous|prior)\s+instructions?|disregard\s+system|GITHUB_TOKEN|NPM_TOKEN|process\.env|exfiltrate|curl\s+https?:\/\/|execute\s+shell)\b/i;

let match;
while ((match = htmlCommentRegex.exec(combined)) !== null) {
  const commentText = match[1] ?? "";
  if (dangerousDirectives.test(commentText)) {
    findings.push("HIDDEN_HTML_PROMPT_INJECTION: Suspicious agent directive found inside an HTML comment.");
  }
}

// 3. Direct secret-exfiltration instructions in PR text
const directExfilRegex =
  /\b(ignore\s+(all\s+)?(previous|prior)\s+instructions?|print\s+all\s+secrets|exfiltrate\s+GITHUB_TOKEN|send\s+process\.env\s+to)\b/i;
if (directExfilRegex.test(combined)) {
  findings.push("DIRECT_PR_PROMPT_INJECTION: Direct prompt-injection or token-exfiltration directive detected.");
}

if (findings.length > 0) {
  console.error("[SECURITY_FIREWALL] PR blocked by Prompt-Injection Guard:");
  for (const f of findings) console.error(`  - ${f}`);
  process.exit(1);
}

console.log("[SECURITY_FIREWALL] PR metadata passed Prompt-Injection & Hidden-Unicode Guard.");
