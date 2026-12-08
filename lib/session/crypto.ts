
import { createHash, randomBytes } from "crypto";

const TOKEN_BYTE_LENGTH = 32;
const TOKEN_HEX_LENGTH = TOKEN_BYTE_LENGTH * 2;

export function hashToken(token: string): string {
  return createHash("sha256")
    .update(token, "utf8")
    .digest("hex");
}

export function generateSecureToken(): string {
  return randomBytes(TOKEN_BYTE_LENGTH).toString("hex");
}

export function isWellFormedToken(
  value: unknown,
): value is string {
  if (
    typeof value !== "string" ||
    value.length !== TOKEN_HEX_LENGTH
  ) {
    return false;
  }

  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);

    const isDigit = code >= 48 && code <= 57;
    const isLowerHex = code >= 97 && code <= 102;

    if (!isDigit && !isLowerHex) {
      return false;
    }
  }

  return true;
}

export function generateInstallationProof(): string {
  return generateSecureToken();
}

export function isWellFormedInstallationProof(
  value: unknown,
): value is string {
  return isWellFormedToken(value);
}

export function hashInstallationProof(
  proof: string,
): string {
  if (!isWellFormedInstallationProof(proof)) {
    throw new Error("Invalid installation proof format");
  }

  return hashToken(proof);
}

export function getCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: Math.max(0, Math.floor(maxAgeSeconds)),
  };
}

export function maxAgeFor(days: number): number {
  if (!Number.isFinite(days) || days < 0) {
    throw new Error("Invalid cookie lifetime");
  }

  return Math.floor(days * 24 * 60 * 60);
}
