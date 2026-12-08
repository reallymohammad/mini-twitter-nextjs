import type { Prisma } from "@prisma/client";

// ------------------------------------------
// ACCOUNT SLOTS
// ------------------------------------------

export type AccountSlot =
  | "SLOT_1"
  | "SLOT_2"
  | "SLOT_3"
  | "SLOT_4"
  | "SLOT_5";

// ------------------------------------------
// INTERNAL SESSION RECORD
// ------------------------------------------

/**
 * Explicit Prisma projection used for every authentication read.
 *
 * It deliberately excludes:
 * - User.passwordHash, email, phone and every other profile column
 * - ClientInstallation.proofHash
 * - Session.ip, uaHash, deviceId and other metadata
 *
 * INTERNAL: records built from this projection contain tokenHash and
 * familyId. They must never be returned from a public Session Core
 * function. Public functions return ValidatedSession, IssuedSession,
 * InstallationInfo or AuthState instead.
 */
export const SESSION_AUTH_SELECT = {
  id: true,
  userId: true,
  deviceAccountId: true,
  tokenHash: true,
  familyId: true,
  tokenVersion: true,
  remember: true,
  rotatedAt: true,
  expiresAt: true,
  absoluteExpiresAt: true,
  revokedAt: true,
  user: {
    select: {
      id: true,
      tokenVersion: true,
      deletedAt: true,
    },
  },
  deviceAccount: {
    select: {
      id: true,
      userId: true,
      installationId: true,
      slot: true,
      installation: {
        select: {
          id: true,
          revokedAt: true,
        },
      },
    },
  },
} satisfies Prisma.SessionSelect;

export type SessionAuthRecord = Prisma.SessionGetPayload<{
  select: typeof SESSION_AUTH_SELECT;
}>;
export type SessionWithInstallation = SessionAuthRecord;

// ------------------------------------------
// SESSION STATE
// ------------------------------------------

export type SessionState =
  | "VALID"
  | "REAUTH_REQUIRED"
  | "EXPIRED"
  | "REVOKED"
  | "TOKEN_VERSION_MISMATCH"
  | "USER_DEACTIVATED"
  | "INSTALLATION_REVOKED"
  | "DEVICE_ACCOUNT_MISSING"
  | "DEVICE_ACCOUNT_MISMATCH";

export type ReauthReason =
  | Exclude<SessionState, "VALID">
  | "UNKNOWN_TOKEN"
  | "TOKEN_REUSE_DETECTED"
  | "SLOT_MISMATCH";

// ------------------------------------------
// PUBLIC, SAFE VIEWS
// ------------------------------------------

/**
 * Safe view of an authenticated Session.
 * Contains no token material, credentials, Proof data or profile data.
 */
export type ValidatedSession = {
  id: string;
  userId: string;
  deviceAccountId: string;
  installationId: string;
  slot: AccountSlot;
  remember: boolean;
  expiresAt: Date;
  absoluteExpiresAt: Date;
};

/**
 * Safe view of a Session that was just created. The raw token is
 * returned separately by createSession() because the caller must
 * deliver it to the client exactly once.
 */
export type IssuedSession = Omit<ValidatedSession, "slot">;

/**
 * Safe view of a ClientInstallation. proofHash is never exposed.
 */
export type InstallationInfo = {
  id: string;
  createdAt: Date;
  lastSeenAt: Date;
};

// ------------------------------------------
// AUTHENTICATION STATE
// ------------------------------------------

/**
 * Result of resolving the active account.
 *
 * Suggested HTTP mapping (to be implemented in Stage 2):
 *
 * - AUTHENTICATED         -> proceed
 * - UNAUTHENTICATED       -> 401 REAUTH_REQUIRED (no credentials)
 * - REAUTH_REQUIRED       -> 401 REAUTH_REQUIRED (credentials invalid)
 * - ROTATION_IN_PROGRESS  -> retryable (for example 503 + Retry-After
 *                            or one transparent retry). It MUST NOT be
 *                            treated as a logout and cookies MUST NOT
 *                            be cleared because of it.
 * - INSTALLATION_CONFLICT -> 409 INSTALLATION_CONFLICT. No private data
 *                            may be returned and no Session is revoked
 *                            automatically.
 *
 * An object of this type is always truthy. Never use `if (!result)`.
 */
export type AuthState =
  | {
      status: "AUTHENTICATED";
      session: ValidatedSession;
    }
  | {
      status: "UNAUTHENTICATED";
      reason: "NO_ACTIVE_SLOT" | "NO_SESSION_TOKEN";
    }
  | {
      status: "REAUTH_REQUIRED";
      slot: AccountSlot;
      reason: ReauthReason;
    }
  | {
      status: "ROTATION_IN_PROGRESS";
    }
  | {
      status: "INSTALLATION_CONFLICT";
    };

export type UnauthenticatedState = Exclude<
  AuthState,
  { status: "AUTHENTICATED" }
>;

// ------------------------------------------
// TOKEN ROTATION
// ------------------------------------------

export type RotationResult =
  | { status: "ROTATED" }
  | { status: "NOT_DUE" }
  | {
      status: "NOT_ROTATED";
      reason: "COOKIES_NOT_WRITABLE" | "STATE_CHANGED";
    }
  | {
      status: "NOT_AUTHENTICATED";
      auth: UnauthenticatedState;
    };

// ------------------------------------------
// LOGGED-OUT ACCOUNT REMOVAL
// ------------------------------------------

/**
 * Failure reasons are for server-side rate limiting and audit only.
 * The Route Handler / Server Action must send the SAME generic
 * response to the client for every failure reason.
 *
 * - INVALID_INPUT       malformed proof, user id, slot or password
 * - NOT_ELIGIBLE        no matching Installation/DeviceAccount/User,
 *                       no password set, or the account still has a
 *                       valid Session (use removeDeviceAccount)
 * - INVALID_CREDENTIALS password did not match
 */
export type RemoveLoggedOutDeviceAccountResult =
  | { removed: true }
  | {
      removed: false;
      reason:
        | "INVALID_INPUT"
        | "NOT_ELIGIBLE"
        | "INVALID_CREDENTIALS";
    };

// ------------------------------------------
// ERRORS
// ------------------------------------------

export type SessionInfrastructureErrorCode =
  | "REAUTH_REQUIRED"
  | "INSTALLATION_CONFLICT"
  | "INSTALLATION_REVOKED"
  | "ACCOUNT_LIMIT_REACHED"
  | "ACCOUNT_ALREADY_ADDED"
  | "SLOT_UNAVAILABLE"
  | "INVALID_SESSION_TOKEN"
  | "INVALID_INSTALLATION_PROOF"
  | "INSTALLATION_NOT_FOUND"
  | "USER_NOT_AVAILABLE"
  | "DEVICE_ACCOUNT_MISMATCH";

export class SessionInfrastructureError extends Error {
  constructor(
    public readonly code: SessionInfrastructureErrorCode,
    message: string = code,
  ) {
    super(message);
    this.name = "SessionInfrastructureError";
  }
}