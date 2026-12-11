import { AuthEventType, Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

import {
  DAY_MS,
  LAST_SEEN_UPDATE_MS,
  INSTALLATION_LAST_SEEN_UPDATE_MS,
  RACE_WINDOW_MS,
  RETENTION_MARGIN_MS,
  ROTATION_MIN_INTERVAL_MS,
  SLIDING_EXPIRATION_DAYS,
} from "./constants";

import {
  generateSecureToken,
  hashToken,
  isWellFormedToken,
} from "./crypto";

import {
  clearActiveCredentialsBestEffort,
  clearActiveSlot,
  clearSessionTokenForSlot,
  getActiveSlot,
  getSessionTokenForSlot,
  setActiveSlot,
  setSessionTokenForSlot,
} from "./cookie";

import { classifySession } from "./validation";
import { createAuthEvent, logAuthEvent } from "./audit";
import { revokeSessionRows } from "./revocation";
import { SESSION_AUTH_SELECT } from "./types";

import type {
  AccountSlot,
  AuthState,
  ReauthReason,
  RotationResult,
  SessionAuthRecord,
  ValidatedSession,
} from "./types";

/**
 * CALL-SITE CONTRACT
 *
 * readActiveSession(now)
 *   - NEVER changes cookies. Safe in Server Components, layouts and
 *     pages. It may still write to the database (lastSeenAt touch,
 *     and token-reuse revocation).
 *
 * resolveActiveSession(now)
 *   - Same result, but clears stale credentials (best effort, never
 *     throws for cookie reasons). Route Handlers and Server Actions
 *     only.
 *
 * rotateActiveSessionIfDue(now)
 *   - MUTATES COOKIES. Route Handlers and Server Actions only. If
 *     cookies cannot be written it refuses to rotate and does NOT
 *     revoke the Session. See the preflight note inside the
 *     function: the preflight does not guarantee that the later
 *     Session-token cookie write succeeds.
 *
 * handleUnknownToken(token, now)
 *   - Database only.
 *
 * FamilyRevocationLockError
 *   - readActiveSession, resolveActiveSession,
 *     rotateActiveSessionIfDue and handleUnknownToken can throw it.
 *     It means: a replayed token was detected but the token family
 *     could not be locked consistently, so NO revocation was
 *     performed. It is an internal, retryable failure. Callers must
 *     map it to a server error (for example 503 with Retry-After).
 *     It must NOT be treated as "unknown token", as a logout, or as
 *     a successful replay handling. The presented token matches no
 *     Session, so the request is never authenticated either way.
 *
 * Remember: AuthState is always truthy. Callers must switch on
 * `status`, never use `if (!result)`.
 */

type UnknownTokenResult =
  | "UNKNOWN"
  | "ROTATION_GRACE"
  | "REUSE_REVOKED";

const ROTATION_MIN_REMAINING_MS = 60 * 1000;
const MAX_FAMILY_LOCK_ATTEMPTS = 3;

/**
 * Thrown when token-reuse was detected but the Session family could
 * not be covered by the acquired Installation / DeviceAccount / User
 * / Session locks within MAX_FAMILY_LOCK_ATTEMPTS attempts.
 *
 * No revocation is performed in that case, because revoking without
 * full lock coverage would violate the canonical lock order
 * (Installation -> DeviceAccount -> User -> Session) and reintroduce
 * the deadlock risk.
 */
export class FamilyRevocationLockError extends Error {
  constructor(public readonly attempts: number) {
    super(
      "Token family could not be locked consistently; no revocation was performed",
    );
    this.name = "FamilyRevocationLockError";
  }
}

// ------------------------------------------
// AUDIT HELPERS
// ------------------------------------------

async function logInstallationConflict(
  userId: string,
  installationId: string,
  sessionId: string,
  sessionCount: number,
  now: Date,
): Promise<void> {
  try {
    const recentEvent = await prisma.authEvent.findFirst({
      where: {
        type: AuthEventType.INSTALLATION_CONFLICT,
        userId,
        installationId,
        createdAt: {
          gte: new Date(now.getTime() - 15 * 60 * 1000),
        },
      },
      select: {
        id: true,
      },
    });

    // Avoid generating an audit event on every request.
    if (recentEvent) return;

    await logAuthEvent({
      type: AuthEventType.INSTALLATION_CONFLICT,
      userId,
      sessionId,
      installationId,
      meta: {
        reason: "MULTIPLE_VALID_SESSIONS",
        validSessionCount: sessionCount,
      },
    });
  } catch {
    // Audit failure must never allow a conflicting session.
  }
}

// ------------------------------------------
// UNKNOWN / CONSUMED TOKEN
// ------------------------------------------

const FAMILY_SESSION_SELECT = {
  id: true,
  userId: true,
  deviceAccountId: true,
  deviceAccount: {
    select: {
      installationId: true,
      userId: true,
    },
  },
} satisfies Prisma.SessionSelect;

type FamilySessionRef = {
  id: string;
  userId: string;
  deviceAccountId: string | null;
  deviceAccount: {
    installationId: string;
    userId: string;
  } | null;
};

type DeviceAccountParents = {
  installationId: string;
  userId: string;
};

/**
 * Locks to acquire, in canonical order:
 * installationIds -> deviceAccountIds -> userIds.
 *
 * `deviceAccounts` keeps every DeviceAccount together with its
 * parents (Installation and User) exactly as observed at discovery,
 * so coverage can be verified pair-wise instead of through
 * independent sets.
 */
type LockPlan = {
  installationIds: string[];
  deviceAccountIds: string[];
  userIds: string[];
  deviceAccounts: Map<string, DeviceAccountParents>;
};

/**
 * The IDs of the rows that the parent-row SELECT ... FOR UPDATE
 * queries ACTUALLY returned. A row that was planned but not returned
 * (for example because it was deleted in the meantime) is not in
 * these sets and therefore does not count as locked.
 */
type AcquiredLocks = {
  installationIds: ReadonlySet<string>;
  deviceAccountIds: ReadonlySet<string>;
  userIds: ReadonlySet<string>;
};

function buildLockPlan(sessions: FamilySessionRef[]): LockPlan {
  const installationIds = new Set<string>();
  const userIds = new Set<string>();
  const deviceAccounts = new Map<string, DeviceAccountParents>();

  for (const session of sessions) {
    userIds.add(session.userId);

    if (session.deviceAccountId && session.deviceAccount) {
      deviceAccounts.set(session.deviceAccountId, {
        installationId: session.deviceAccount.installationId,
        userId: session.deviceAccount.userId,
      });

      installationIds.add(session.deviceAccount.installationId);
      userIds.add(session.deviceAccount.userId);
    }
  }

  return {
    installationIds: [...installationIds].sort(),
    deviceAccountIds: [...deviceAccounts.keys()].sort(),
    userIds: [...userIds].sort(),
    deviceAccounts,
  };
}

/**
 * True only when EVERY Session of the freshly re-read family is
 * consistent with the plan that was used to acquire the locks.
 *
 * Coverage is verified pair-wise:
 * - the Session's User must be in the plan;
 * - a Session without a DeviceAccount must also have no
 *   DeviceAccount relation (consistent state);
 * - otherwise its DeviceAccount must be in the plan, and the
 *   Installation and User that DeviceAccount belongs to NOW must be
 *   exactly the pair that was planned for it;
 * - the Session's own userId must equal the userId of its
 *   DeviceAccount (ownership consistency).
 *
 * This only compares the fresh state with the plan. It does NOT
 * prove that any row was locked; see isCoveredByAcquiredLocks().
 */
function isCoveredByPlan(
  sessions: FamilySessionRef[],
  plan: LockPlan,
): boolean {
  const users = new Set(plan.userIds);

  return sessions.every((session) => {
    if (!users.has(session.userId)) {
      return false;
    }

    if (session.deviceAccountId === null) {
      return session.deviceAccount === null;
    }

    if (session.deviceAccount === null) {
      return false;
    }

    // A Session must belong to the same User as its DeviceAccount.
    if (session.userId !== session.deviceAccount.userId) {
      return false;
    }

    const locked = plan.deviceAccounts.get(
      session.deviceAccountId,
    );

    if (!locked) {
      return false;
    }

    return (
      locked.installationId ===
        session.deviceAccount.installationId &&
      locked.userId === session.deviceAccount.userId
    );
  });
}

/**
 * True only when every parent row that a Session of the freshly
 * re-read family requires is present in the sets of IDs that the
 * FOR UPDATE queries actually returned:
 * - its User;
 * - its DeviceAccount (if any);
 * - the Installation and the User of that DeviceAccount.
 */
function isCoveredByAcquiredLocks(
  sessions: FamilySessionRef[],
  acquired: AcquiredLocks,
): boolean {
  return sessions.every((session) => {
    if (!acquired.userIds.has(session.userId)) {
      return false;
    }

    if (session.deviceAccountId === null) {
      return session.deviceAccount === null;
    }

    if (session.deviceAccount === null) {
      return false;
    }

    return (
      acquired.deviceAccountIds.has(session.deviceAccountId) &&
      acquired.installationIds.has(
        session.deviceAccount.installationId,
      ) &&
      acquired.userIds.has(session.deviceAccount.userId)
    );
  });
}

type FamilyRevocationOutcome =
  | { kind: "DONE"; revokedCount: number }
  | { kind: "RETRY" }
  | { kind: "GONE" };

type ConsumedTokenRef = {
  sessionId: string | null;
  userId: string;
  familyId: string;
};

/**
 * Revokes every Session of a token family using the shared lock
 * order Installation -> DeviceAccount -> User -> Session.
 *
 * 1. The family is discovered WITHOUT locks.
 * 2. Installations, DeviceAccounts and Users from the plan are
 *    locked in that order, then the family's Session rows. The IDs
 *    returned by each locking query are recorded: only rows that
 *    were actually returned count as locked.
 * 3. The family is re-read after all locks are held. If ANY Session
 *    is not locked itself, or is not covered by the plan AND by the
 *    parent rows actually locked, nothing is revoked and RETRY is
 *    returned (the caller re-discovers).
 * 4. revokeSessionRows is called only when coverage is complete, and
 *    its scope is limited to the family AND the exact Session IDs
 *    that were validated in step 3. It takes its own row locks on
 *    the target Sessions, which is safe because their parents are
 *    already locked.
 *
 * Locking the User before the Sessions also covers the foreign-key
 * lock (FOR KEY SHARE on User) taken by the AuthEvent insert, which
 * previously inverted the order.
 *
 * There is intentionally no "force" path: revocation without full
 * lock coverage is never performed.
 */
async function revokeFamilyInOrder(
  consumed: ConsumedTokenRef,
  tokenHash: string,
  now: Date,
): Promise<FamilyRevocationOutcome> {
  const discovered = await prisma.session.findMany({
    where: { familyId: consumed.familyId },
    select: FAMILY_SESSION_SELECT,
    orderBy: { id: "asc" },
  });

  const plan = buildLockPlan(discovered);

  return prisma.$transaction(
    async (tx): Promise<FamilyRevocationOutcome> => {
      const acquiredInstallationIds = new Set<string>();
      const acquiredDeviceAccountIds = new Set<string>();
      const acquiredUserIds = new Set<string>();
      const lockedSessionIds = new Set<string>();

      // 1. Installations
      if (plan.installationIds.length > 0) {
        const rows = await tx.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`
            SELECT "id"
            FROM "ClientInstallation"
            WHERE "id" IN (${Prisma.join(plan.installationIds)})
            ORDER BY "id"
            FOR UPDATE
          `,
        );

        for (const row of rows) {
          acquiredInstallationIds.add(row.id);
        }
      }

      // 2. DeviceAccounts
      if (plan.deviceAccountIds.length > 0) {
        const rows = await tx.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`
            SELECT "id"
            FROM "DeviceAccount"
            WHERE "id" IN (${Prisma.join(plan.deviceAccountIds)})
            ORDER BY "id"
            FOR UPDATE
          `,
        );

        for (const row of rows) {
          acquiredDeviceAccountIds.add(row.id);
        }
      }

      // 3. Users (deleted users are locked too: their Sessions must
      //    still be revoked and the audit FK must be safe)
      if (plan.userIds.length > 0) {
        const rows = await tx.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`
            SELECT "id"
            FROM "User"
            WHERE "id" IN (${Prisma.join(plan.userIds)})
            ORDER BY "id"
            FOR UPDATE
          `,
        );

        for (const row of rows) {
          acquiredUserIds.add(row.id);
        }
      }

      // 4. Sessions of the family
      const sessionLockRows = await tx.$queryRaw<
        Array<{ id: string }>
      >(
        Prisma.sql`
          SELECT "id"
          FROM "Session"
          WHERE "familyId" = ${consumed.familyId}
          ORDER BY "id"
          FOR UPDATE
        `,
      );

      for (const row of sessionLockRows) {
        lockedSessionIds.add(row.id);
      }

      // Fresh validation after all locks are held.
      const stillConsumed = await tx.consumedToken.findUnique({
        where: { tokenHash },
        select: { id: true },
      });

      if (!stillConsumed) {
        return { kind: "GONE" };
      }

      const fresh = await tx.session.findMany({
        where: { familyId: consumed.familyId },
        select: FAMILY_SESSION_SELECT,
        orderBy: { id: "asc" },
      });

      // Every fresh Session must itself have been locked. A Session
      // that appeared after the Session lock query was executed is
      // not covered.
      if (
        !fresh.every((session) =>
          lockedSessionIds.has(session.id),
        )
      ) {
        return { kind: "RETRY" };
      }

      const acquired: AcquiredLocks = {
        installationIds: acquiredInstallationIds,
        deviceAccountIds: acquiredDeviceAccountIds,
        userIds: acquiredUserIds,
      };

      // Never revoke unless every Session of the fresh family is
      // consistent with the plan AND all of its required parent rows
      // were actually returned by the locking queries.
      if (
        !isCoveredByPlan(fresh, plan) ||
        !isCoveredByAcquiredLocks(fresh, acquired)
      ) {
        return { kind: "RETRY" };
      }

      // Revoke exactly the Sessions that were validated above.
      const freshIds = fresh.map((session) => session.id);

      if (freshIds.length === 0) {
        return { kind: "DONE", revokedCount: 0 };
      }

      const revoked = await revokeSessionRows(
        {
          familyId: consumed.familyId,
          id: { in: freshIds },
        },
        "TOKEN_REUSE_DETECTED",
        now,
        tx,
      );

      if (revoked.count > 0) {
        // Derive the audit identity from the validated fresh
        // Session that the consumed token belonged to. That
        // Session's User was verified above (it is locked and
        // matches its DeviceAccount's User). If the Session is not
        // part of the validated family, no identity is recorded.
        const consumedSession =
          consumed.sessionId === null
            ? undefined
            : fresh.find(
                (session) => session.id === consumed.sessionId,
              );

        await createAuthEvent(tx, {
          type: AuthEventType.TOKEN_REUSE_DETECTED,
          userId: consumedSession?.userId ?? null,
          sessionId: consumedSession?.id ?? null,
          meta: {
            familyId: consumed.familyId,
            revokedSessionCount: revoked.count,
          },
        });
      }

      return {
        kind: "DONE",
        revokedCount: revoked.count,
      };
    },
  );
}

/**
 * DATABASE ONLY. Classifies a token that matches no Session.
 *
 * - ROTATION_GRACE: the token was consumed moments ago by a
 *   rotation. The caller must treat this as "retry", never as logout.
 * - REUSE_REVOKED: a consumed token was replayed after the grace
 *   window; the whole family was revoked.
 * - UNKNOWN: nothing is known about this token (or its consumed
 *   record was removed while the family was being locked).
 *
 * Throws FamilyRevocationLockError when replay was detected but the
 * family could not be locked consistently within
 * MAX_FAMILY_LOCK_ATTEMPTS attempts. In that case nothing was
 * revoked; this is never reported as UNKNOWN or as success.
 */
export async function handleUnknownToken(
  token: unknown,
  now: Date = new Date(),
): Promise<UnknownTokenResult> {
  if (!isWellFormedToken(token)) {
    return "UNKNOWN";
  }

  const tokenHash = hashToken(token);

  const consumed = await prisma.consumedToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      sessionId: true,
      userId: true,
      familyId: true,
      consumedAt: true,
      expiresAt: true,
    },
  });

  if (!consumed || consumed.expiresAt <= now) {
    return "UNKNOWN";
  }

  const age =
    now.getTime() - consumed.consumedAt.getTime();

  // Clock skew or concurrent rotation must not trigger replay
  // revocation.
  if (age < 0 || age <= RACE_WINDOW_MS) {
    return "ROTATION_GRACE";
  }

  for (
    let attempt = 1;
    attempt <= MAX_FAMILY_LOCK_ATTEMPTS;
    attempt++
  ) {
    const outcome = await revokeFamilyInOrder(
      consumed,
      tokenHash,
      now,
    );

    if (outcome.kind === "RETRY") {
      continue;
    }

    if (outcome.kind === "GONE") {
      return "UNKNOWN";
    }

    return outcome.revokedCount > 0
      ? "REUSE_REVOKED"
      : "UNKNOWN";
  }

  // Coverage was never complete. Nothing was revoked.
  throw new FamilyRevocationLockError(
    MAX_FAMILY_LOCK_ATTEMPTS,
  );
}

// ------------------------------------------
// ACTIVE SESSION EVALUATION (INTERNAL)
// ------------------------------------------

type CleanupAction = "NONE" | "CLEAR_ACTIVE_CREDENTIALS";

type Evaluation = {
  state: AuthState;
  cleanup: CleanupAction;
  slot: AccountSlot | null;
  record: SessionAuthRecord | null;
};

function reauth(
  slot: AccountSlot,
  reason: ReauthReason,
): Evaluation {
  return {
    state: { status: "REAUTH_REQUIRED", slot, reason },
    cleanup: "CLEAR_ACTIVE_CREDENTIALS",
    slot,
    record: null,
  };
}

function rotationInProgress(slot: AccountSlot): Evaluation {
  return {
    state: { status: "ROTATION_IN_PROGRESS" },
    cleanup: "NONE",
    slot,
    record: null,
  };
}

function toValidatedSession(
  record: SessionAuthRecord,
  deviceAccount: NonNullable<SessionAuthRecord["deviceAccount"]>,
): ValidatedSession {
  return {
    id: record.id,
    userId: record.userId,
    deviceAccountId: deviceAccount.id,
    installationId: deviceAccount.installationId,
    slot: deviceAccount.slot,
    remember: record.remember,
    expiresAt: record.expiresAt,
    absoluteExpiresAt: record.absoluteExpiresAt,
  };
}

/**
 * Evaluates the active account. Never writes cookies; the caller
 * decides whether to apply the returned cleanup action.
 *
 * May throw FamilyRevocationLockError (see handleUnknownToken). It is
 * deliberately not caught here: it must not be reported as an
 * unknown token or as a successfully handled replay.
 */
async function evaluateActiveSession(
  now: Date,
): Promise<Evaluation> {
  const slot = await getActiveSlot();

  if (!slot) {
    return {
      state: {
        status: "UNAUTHENTICATED",
        reason: "NO_ACTIVE_SLOT",
      },
      cleanup: "NONE",
      slot: null,
      record: null,
    };
  }

  const token = await getSessionTokenForSlot(slot);

  if (!isWellFormedToken(token)) {
    // The pointer refers to a slot without credentials (for example
    // after account removal). Never fall back to another account.
    return {
      state: {
        status: "UNAUTHENTICATED",
        reason: "NO_SESSION_TOKEN",
      },
      cleanup: "CLEAR_ACTIVE_CREDENTIALS",
      slot,
      record: null,
    };
  }

  const tokenHash = hashToken(token);

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: SESSION_AUTH_SELECT,
  });

  if (!session) {
    const unknownResult = await handleUnknownToken(
      token,
      now,
    );

    // A concurrent rotation may not have delivered its new cookie
    // yet. This is not a logout and no cookie may be cleared.
    if (unknownResult === "ROTATION_GRACE") {
      return rotationInProgress(slot);
    }

    return reauth(
      slot,
      unknownResult === "REUSE_REVOKED"
        ? "TOKEN_REUSE_DETECTED"
        : "UNKNOWN_TOKEN",
    );
  }

  const classification = classifySession(session, now);

  if (classification !== "VALID") {
    return reauth(slot, classification);
  }

  const deviceAccount = session.deviceAccount;

  if (!deviceAccount) {
    return reauth(slot, "DEVICE_ACCOUNT_MISSING");
  }

  if (deviceAccount.slot !== slot) {
    return reauth(slot, "SLOT_MISMATCH");
  }

  // ----------------------------------------
  // TOUCH SESSION AND SLIDING EXPIRATION
  // ----------------------------------------

  const touchThreshold = new Date(
    now.getTime() - LAST_SEEN_UPDATE_MS,
  );

  const touchData: Prisma.SessionUpdateManyMutationInput = {
    lastSeenAt: now,
  };

  if (session.remember) {
    const slidingExpiry = new Date(
      now.getTime() + SLIDING_EXPIRATION_DAYS * DAY_MS,
    );

    const nextExpiresAt = new Date(
      Math.min(
        slidingExpiry.getTime(),
        session.absoluteExpiresAt.getTime(),
      ),
    );

    if (nextExpiresAt > session.expiresAt) {
      touchData.expiresAt = nextExpiresAt;
    }
  }

  await prisma.session.updateMany({
    where: {
      id: session.id,
      tokenHash,
      revokedAt: null,
      expiresAt: { gt: now },
      absoluteExpiresAt: { gt: now },
      lastSeenAt: { lt: touchThreshold },
    },
    data: touchData,
  });

  // ----------------------------------------
  // TOUCH INSTALLATION
  // ----------------------------------------

  const installationTouchThreshold = new Date(
    now.getTime() - INSTALLATION_LAST_SEEN_UPDATE_MS,
  );

  await prisma.clientInstallation.updateMany({
    where: {
      id: deviceAccount.installationId,
      revokedAt: null,
      lastSeenAt: { lt: installationTouchThreshold },
    },
    data: {
      lastSeenAt: now,
    },
  });

  // ----------------------------------------
  // FINAL REVALIDATION
  // ----------------------------------------

  // Never use the pre-touch record: another request may have
  // rotated, revoked or changed it.
  const current = await prisma.session.findUnique({
    where: { id: session.id },
    select: SESSION_AUTH_SELECT,
  });

  if (!current) {
    return reauth(slot, "UNKNOWN_TOKEN");
  }

  // Only a rotation changes tokenHash. This request carried the old
  // cookie: it is a rotation race, not a logout.
  if (current.tokenHash !== tokenHash) {
    return rotationInProgress(slot);
  }

  const currentClassification = classifySession(current, now);

  if (currentClassification !== "VALID") {
    return reauth(slot, currentClassification);
  }

  const currentDeviceAccount = current.deviceAccount;

  if (
    !currentDeviceAccount ||
    currentDeviceAccount.slot !== slot ||
    currentDeviceAccount.installationId !==
      deviceAccount.installationId
  ) {
    return reauth(slot, "SLOT_MISMATCH");
  }

  // ----------------------------------------
  // INSTALLATION CONFLICT DETECTION
  // ----------------------------------------

  const installationId = currentDeviceAccount.installationId;

  const conflictCheck = await prisma.$transaction(
    async (tx) => {
      // Serialize conflict detection with session creation.
      const installationRows = await tx.$queryRaw<
        Array<{ id: string }>
      >(
        Prisma.sql`
          SELECT "id"
          FROM "ClientInstallation"
          WHERE
            "id" = ${installationId}
            AND "revokedAt" IS NULL
          FOR SHARE
        `,
      );

      if (installationRows.length === 0) {
        return {
          installationActive: false,
          currentSessionValid: false,
          validSessionCount: 0,
        };
      }

      const installationSessions =
        await tx.session.findMany({
          where: {
            userId: current.userId,
            revokedAt: null,
            expiresAt: { gt: now },
            absoluteExpiresAt: { gt: now },
            deviceAccount: {
              is: {
                installationId,
              },
            },
          },
          select: SESSION_AUTH_SELECT,
        });

      const validSessions = installationSessions.filter(
        (candidate) =>
          classifySession(candidate, now) === "VALID",
      );

      return {
        installationActive: true,
        currentSessionValid: validSessions.some(
          (candidate) => candidate.id === current.id,
        ),
        validSessionCount: validSessions.length,
      };
    },
     {
    maxWait: 10_000,
  },
  );

  if (!conflictCheck.installationActive) {
    return reauth(slot, "INSTALLATION_REVOKED");
  }

  if (!conflictCheck.currentSessionValid) {
    return reauth(slot, "REVOKED");
  }

  if (conflictCheck.validSessionCount >= 2) {
    await logInstallationConflict(
      current.userId,
      installationId,
      current.id,
      conflictCheck.validSessionCount,
      now,
    );

    // No private data, no automatic revocation, no cookie cleanup.
    return {
      state: { status: "INSTALLATION_CONFLICT" },
      cleanup: "NONE",
      slot,
      record: null,
    };
  }

  return {
    state: {
      status: "AUTHENTICATED",
      session: toValidatedSession(current, currentDeviceAccount),
    },
    cleanup: "NONE",
    slot,
    record: current,
  };
}

async function applyCleanup(
  evaluation: Evaluation,
): Promise<void> {
  if (
    evaluation.cleanup === "CLEAR_ACTIVE_CREDENTIALS" &&
    evaluation.slot
  ) {
    await clearActiveCredentialsBestEffort(evaluation.slot);
  }
}

// ------------------------------------------
// PUBLIC: READ ACTIVE SESSION
// ------------------------------------------

/**
 * Resolves the active account WITHOUT changing any cookie.
 * Safe in Server Components, layouts and pages.
 *
 * May throw FamilyRevocationLockError (see the call-site contract).
 */
export async function readActiveSession(
  now: Date = new Date(),
): Promise<AuthState> {
  const evaluation = await evaluateActiveSession(now);

  return evaluation.state;
}

/**
 * Resolves the active account and clears stale credentials
 * (best effort). Route Handlers and Server Actions only.
 *
 * May throw FamilyRevocationLockError (see the call-site contract).
 */
export async function resolveActiveSession(
  now: Date = new Date(),
): Promise<AuthState> {
  const evaluation = await evaluateActiveSession(now);

  await applyCleanup(evaluation);

  return evaluation.state;
}

// ------------------------------------------
// PUBLIC: TOKEN ROTATION
// ------------------------------------------

/**
 * MUTATES COOKIES. Route Handlers and Server Actions only.
 *
 * Rotation is refused (without any revocation) when the preflight
 * shows that cookies cannot be written. IMPORTANT: the preflight
 * only re-writes the active-slot pointer cookie. It proves that
 * cookies are writable in this context, but it does NOT guarantee
 * that writing the Session-token cookie afterwards will succeed
 * (a different cookie, a token/max-age validation failure, or any
 * later runtime failure can still occur).
 *
 * Therefore the post-commit handling stays fail closed: once the
 * rotation is committed, a failure to deliver the new token revokes
 * the Session, clears the local credentials and rethrows.
 */
export async function rotateActiveSessionIfDue(
  now: Date = new Date(),
): Promise<RotationResult> {
  const evaluation = await evaluateActiveSession(now);
  const { state, record } = evaluation;

  if (state.status !== "AUTHENTICATED") {
    await applyCleanup(evaluation);

    return { status: "NOT_AUTHENTICATED", auth: state };
  }

  if (!record || !record.deviceAccount) {
    return { status: "NOT_ROTATED", reason: "STATE_CHANGED" };
  }

  const rotationThreshold = new Date(
    now.getTime() - ROTATION_MIN_INTERVAL_MS,
  );

  if (record.rotatedAt > rotationThreshold) {
    return { status: "NOT_DUE" };
  }

  // Rotating a Session that is about to expire is pointless and
  // would make the cookie write fail on a zero max-age.
  if (
    record.absoluteExpiresAt.getTime() - now.getTime() <=
    ROTATION_MIN_REMAINING_MS
  ) {
    return { status: "NOT_DUE" };
  }

  const slot: AccountSlot = state.session.slot;
  const installationId = state.session.installationId;
  const deviceAccountId = state.session.deviceAccountId;
  const remember = record.remember;
  const oldTokenHash = record.tokenHash;

  // PREFLIGHT (cookie writability only).
  //
  // Re-writing the active-slot pointer is idempotent. In a context
  // where cookies cannot be modified (for example a Server
  // Component) it throws BEFORE anything in the database has been
  // rotated, so the Session stays untouched and valid.
  //
  // This is NOT a guarantee that the Session-token cookie write
  // below will succeed; that case is handled fail-closed after the
  // commit.
  try {
    await setActiveSlot(slot, {
      remember,
      absoluteExpiresAt: record.absoluteExpiresAt,
    });
  } catch {
    return {
      status: "NOT_ROTATED",
      reason: "COOKIES_NOT_WRITABLE",
    };
  }

  const newToken = generateSecureToken();
  const newTokenHash = hashToken(newToken);

  const rotation = await prisma.$transaction(
    async (tx) => {
      // Lock order: Installation -> DeviceAccount -> User -> Session.

      const installationRows = await tx.$queryRaw<
        Array<{ id: string }>
      >(
        Prisma.sql`
          SELECT "id"
          FROM "ClientInstallation"
          WHERE "id" = ${installationId}
          FOR UPDATE
        `,
      );

      if (installationRows.length === 0) {
        return null;
      }

      const deviceAccountRows = await tx.$queryRaw<
        Array<{ id: string }>
      >(
        Prisma.sql`
          SELECT "id"
          FROM "DeviceAccount"
          WHERE
            "id" = ${deviceAccountId}
            AND "installationId" = ${installationId}
            AND "userId" = ${record.userId}
          FOR UPDATE
        `,
      );

      if (deviceAccountRows.length === 0) {
        return null;
      }

      const userRows = await tx.$queryRaw<
        Array<{ id: string }>
      >(
        Prisma.sql`
          SELECT "id"
          FROM "User"
          WHERE
            "id" = ${record.userId}
            AND "deletedAt" IS NULL
          FOR UPDATE
        `,
      );

      if (userRows.length === 0) {
        return null;
      }

      await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`
          SELECT "id"
          FROM "Session"
          WHERE "id" = ${record.id}
          FOR UPDATE
        `,
      );

      const current = await tx.session.findUnique({
        where: { id: record.id },
        select: SESSION_AUTH_SELECT,
      });

      if (
        !current ||
        current.tokenHash !== oldTokenHash ||
        !current.deviceAccount ||
        current.deviceAccount.id !== deviceAccountId ||
        current.deviceAccount.slot !== slot ||
        current.deviceAccount.installationId !== installationId ||
        classifySession(current, now) !== "VALID"
      ) {
        return null;
      }

      if (current.rotatedAt > rotationThreshold) {
        return null;
      }

      const updated = await tx.session.updateMany({
        where: {
          id: current.id,
          tokenHash: oldTokenHash,
          revokedAt: null,
          expiresAt: { gt: now },
          absoluteExpiresAt: { gt: now },
        },
        data: {
          tokenHash: newTokenHash,
          rotatedAt: now,
          lastSeenAt: now,
        },
      });

      if (updated.count !== 1) {
        return null;
      }

      // Preserve the consumed token for replay detection.
      await tx.consumedToken.create({
        data: {
          tokenHash: oldTokenHash,
          sessionId: current.id,
          userId: current.userId,
          familyId: current.familyId,
          consumedAt: now,
          expiresAt: new Date(
            current.absoluteExpiresAt.getTime() +
              RETENTION_MARGIN_MS,
          ),
        },
      });

      await createAuthEvent(tx, {
        type: AuthEventType.TOKEN_ROTATED,
        userId: current.userId,
        sessionId: current.id,
        installationId,
        meta: {
          slot,
        },
      });

      return {
        absoluteExpiresAt: current.absoluteExpiresAt,
      };
    },
  );

  if (!rotation) {
    return { status: "NOT_ROTATED", reason: "STATE_CHANGED" };
  }

  // The database token is rotated. Deliver the new cookie.
  try {
    await setSessionTokenForSlot(slot, newToken, {
      remember,
      absoluteExpiresAt: rotation.absoluteExpiresAt,
    });
  } catch (error) {
    // FAIL CLOSED. The rotation is committed but the new token could
    // not be delivered (the preflight does not rule this out). A
    // token that cannot be delivered must not remain active.
    try {
      
await prisma.$transaction(async (tx) => {
  // 1. Installation
  const installationRows = await tx.$queryRaw<
    Array<{ id: string }>
  >(
    Prisma.sql`
      SELECT "id"
      FROM "ClientInstallation"
      WHERE "id" = ${installationId}
      FOR UPDATE
    `,
  );

  if (
    installationRows.length !== 1 ||
    installationRows[0]!.id !== installationId
  ) {
    throw new Error(
      "Installation lock could not be acquired after rotation cookie failure",
    );
  }

  // 2. DeviceAccount
  const deviceAccountRows = await tx.$queryRaw<
    Array<{ id: string }>
  >(
    Prisma.sql`
      SELECT "id"
      FROM "DeviceAccount"
      WHERE
        "id" = ${deviceAccountId}
        AND "installationId" = ${installationId}
        AND "userId" = ${record.userId}
      FOR UPDATE
    `,
  );

  if (
    deviceAccountRows.length !== 1 ||
    deviceAccountRows[0]!.id !== deviceAccountId
  ) {
    throw new Error(
      "DeviceAccount lock could not be acquired after rotation cookie failure",
    );
  }

  // 3. User
  const userRows = await tx.$queryRaw<
    Array<{ id: string }>
  >(
    Prisma.sql`
      SELECT "id"
      FROM "User"
      WHERE "id" = ${record.userId}
      FOR UPDATE
    `,
  );

  if (
    userRows.length !== 1 ||
    userRows[0]!.id !== record.userId
  ) {
    throw new Error(
      "User lock could not be acquired after rotation cookie failure",
    );
  }

  // 4. Revoke the exact Session
  const revoked = await revokeSessionRows(
    { id: record.id },
    "TOKEN_ROTATION_COOKIE_FAILURE",
    new Date(),
    tx,
  );


        if (revoked.count > 0) {
          await createAuthEvent(tx, {
            type: AuthEventType.SESSION_REVOKED,
            userId: record.userId,
            sessionId: record.id,
            installationId,
            meta: {
              reason: "TOKEN_ROTATION_COOKIE_FAILURE",
            },
          });
        }
      });
    } catch (revocationError) {
      // Preserve the original cookie-write error.
      console.error(
        "Failed to revoke session after token cookie write failure",
        revocationError,
      );
    }

    await Promise.all([
      clearSessionTokenForSlot(slot).catch(() => null),
      clearActiveSlot().catch(() => null),
    ]);

    throw error;
  }

  return { status: "ROTATED" };
}