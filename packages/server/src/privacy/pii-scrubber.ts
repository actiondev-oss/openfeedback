export interface ScrubResult {
  text: string;
  redactedCount: number;
}

const PII_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "[REDACTED_JWT]", regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { label: "[REDACTED_TOKEN]", regex: /\b(Bearer\s+[A-Za-z0-9._-]{16,}|gho_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,})\b/gi },
  { label: "[REDACTED_EMAIL]", regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi },
  { label: "[REDACTED_CPF]", regex: /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g },
  { label: "[REDACTED_CNPJ]", regex: /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g },
  { label: "[REDACTED_CARD]", regex: /\b(?:\d[ -]*?){13,16}\b/g },
  { label: "[REDACTED_PHONE]", regex: /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2}\)?[\s-]?)9?\d{4}[\s-]?\d{4}\b/g },
];

export function scrubPii(input: string): ScrubResult {
  let text = input;
  let redactedCount = 0;

  for (const { label, regex } of PII_PATTERNS) {
    text = text.replace(regex, () => {
      redactedCount += 1;
      return label;
    });
  }

  return { text, redactedCount };
}

export function sanitizeUrlPath(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl, "https://placeholder.local");
    return parsed.pathname || "/";
  } catch {
    return rawUrl.split("?")[0]?.slice(0, 500);
  }
}
