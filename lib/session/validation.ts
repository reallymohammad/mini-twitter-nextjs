
import type {
  SessionWithInstallation,
  SessionState,
} from "./types";

export function classifySession(
  session: SessionWithInstallation,
  now: Date = new Date(),
): SessionState {
  if (session.revokedAt !== null) {
    return "REVOKED";
  }

  if (
    session.expiresAt.getTime() <= now.getTime() ||
    session.absoluteExpiresAt.getTime() <= now.getTime()
  ) {
    return "EXPIRED";
  }

  if (session.user.deletedAt !== null) {
    return "USER_DEACTIVATED";
  }

  if (session.tokenVersion !== session.user.tokenVersion) {
    return "TOKEN_VERSION_MISMATCH";
  }

  if (!session.deviceAccount) {
    return "DEVICE_ACCOUNT_MISSING";
  }

  if (session.deviceAccount.userId !== session.userId) {
    return "DEVICE_ACCOUNT_MISMATCH";
  }

  if (session.deviceAccount.installation.revokedAt !== null) {
    return "INSTALLATION_REVOKED";
  }

  return "VALID";
}

export function isSessionValid(
  session: SessionWithInstallation,
  now: Date = new Date(),
): boolean {
  return classifySession(session, now) === "VALID";
}

/**
 * Legacy compatibility only.
 * New slot-bound authentication must use classifySession().
 */

