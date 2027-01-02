import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export interface HumanUserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  tenantId: string;
  role: "owner" | "admin" | "member";
  complianceClearance: boolean;
  createdAt: string;
}

export interface HumanSessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
}

export interface HumanActivationRecord {
  id: string;
  email: string;
  orgName: string;
  tenantId: string;
  tokenHash: string;
  expiresAt: string;
  consumedAt?: string;
  createdAt: string;
}

export const ACTIVATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function generateActivationToken(): { token: string; tokenHash: string } {
  const token = `of_act_${randomBytes(24).toString("base64url")}`;
  const tokenHash = hashSessionToken(token);
  return { token, tokenHash };
}

export interface PublicHumanUser {
  id: string;
  email: string;
  name: string;
  tenantId: string;
  role: "owner" | "admin" | "member";
  complianceClearance: boolean;
  createdAt: string;
}

export const SESSION_COOKIE_NAME = "of_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function generateSessionToken(): { token: string; tokenHash: string } {
  const token = `of_sess_${randomBytes(32).toString("base64url")}`;
  const tokenHash = hashSessionToken(token);
  return { token, tokenHash };
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export function buildSessionCookie(token: string, isSecure: boolean, maxAgeSeconds = 604800): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}

export function toPublicUser(user: HumanUserRecord): PublicHumanUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    tenantId: user.tenantId,
    role: user.role,
    complianceClearance: user.complianceClearance,
    createdAt: user.createdAt,
  };
}
