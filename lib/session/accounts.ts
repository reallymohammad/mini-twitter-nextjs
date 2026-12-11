import bcrypt from "bcryptjs";
import { AuthEventType, Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

import {
  ACCOUNT_SLOTS,
  MAX_PASSWORD_INPUT_LENGTH,
  USER_ID_PATTERN,
  isAccountSlot,
} from "./constants";

import {
  clearActiveSlot,
  clearAllInstallationCookies,
  clearSessionTokenForSlot,
  getActiveSlot,
  getSessionTokenForSlot,
  setActiveSlot,
} from "./cookie";

import {
  hashInstallationProof,
  hashToken,
  isWellFormedInstallationProof,
  isWellFormedToken,
} from "./crypto";

import { classifySession } from "./validation";
import { createAuthEvent, logAuthEvent } from "./audit";
import { getClientContext } from "./context";
import { revokeSessionRows } from "./revocation";
import { SESSION_AUTH_SELECT } from "./types";

import type {
  AccountSlot,
  RemoveLoggedOutDeviceAccountResult,
  SessionAuthRecord,
} from "./types";

/**
 * COOKIE CONTRACT
 *
 * Every exported function in this file MUTATES COOKIES and must be
 * called from a Route Handler or Server Action only. Cookie cleanup
 * after a committed database change is best effort: the database is
 * authoritative and a cookie that could not be cleared is evaluated
 * (and cleaned up) again on the next request.
 *
 *  * Account removal preserves the active-slot pointer when an
 * inactive account is removed. When the active account is removed,
 * a remaining valid account is activated if possible; otherwise
 * the active-slot pointer is cleared.
 *
 * Logout preserves the active-slot pointer. A pointer without a
 * slot token is harmless: it resolves to UNAUTHENTICATED and is
 * cleaned up by resolveActiveSession().
 * resolves to UNAUTHENTICATED and is cleaned up by
 * resolveActiveSession(). It never falls back to another account.
 * Login and add-account flows must set the pointer explicitly with
 * activateSlotCredentials().
 */

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type SlotSession = {
  session: SessionAuthRecord;
  tokenHash: string;
};

export type RemoveLoggedOutDeviceAccountInput = {
  proof: unknown;
  installationId: unknown;
  userId: unknown;
  slot: unknown;
  password: unknown;
};

/**
 * Internal control-flow signal used to roll back a transaction when
 * a consistency check fails AFTER writes have started. It never
 * leaves this module.
 */
class TransactionAbort extends Error {
  constructor() {
    super("TRANSACTION_ABORTED");
    this.name = "TransactionAbort";
  }
}

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

async function getSessionForSlot(
  slot: AccountSlot,
  now: Date,
): Promise<SlotSession | null> {
  if (!isAccountSlot(slot)) {
    return null;
  }

  const token = await getSessionTokenForSlot(slot);

  if (!isWellFormedToken(token)) {
    return null;
  }

  const tokenHash = hashToken(token);

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: SESSION_AUTH_SELECT,
  });

  if (
    !session ||
    classifySession(session, now) !== "VALID" ||
    !session.deviceAccount ||
    session.deviceAccount.slot !== slot
  ) {
    return null;
  }

  return { session, tokenHash };
}

/**
 * Shared lock order:
 *
 * Installation -> DeviceAccount -> User -> Session
 *
 * After the locks the Session is re-read and the original token
 * must still be valid.
 */
async function lockAndValidateSlotSession(
  tx: Prisma.TransactionClient,
  initialSession: SessionAuthRecord,
  expectedTokenHash: string,
  slot: AccountSlot,
  now: Date,
): Promise<SessionAuthRecord | null> {
  const deviceAccount = initialSession.deviceAccount;

  if (!deviceAccount) {
    return null;
  }

  const installationId = deviceAccount.installationId;
  const deviceAccountId = deviceAccount.id;
  const userId = initialSession.userId;

  // 1. Installation
  const installationRows = await tx.$queryRaw<
    Array<{ id: string }>
  >(
    Prisma.sql`
      SELECT "id"
      FROM "ClientInstallation"
      WHERE
        "id" = ${installationId}
        AND "revokedAt" IS NULL
      FOR UPDATE
    `,
  );

  if (installationRows.length === 0) {
    return null;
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
        AND "userId" = ${userId}
        AND "slot" = ${slot}::"AccountSlot"
      FOR UPDATE
    `,
  );

  if (deviceAccountRows.length === 0) {
    return null;
  }

  // 3. User
  const userRows = await tx.$queryRaw<
    Array<{ id: string }>
  >(
    Prisma.sql`
      SELECT "id"
      FROM "User"
      WHERE
        "id" = ${userId}
        AND "deletedAt" IS NULL
      FOR UPDATE
    `,
  );

  if (userRows.length === 0) {
    return null;
  }

  // 4. Session
  await tx.$queryRaw<Array<{ id: string }>>(
    Prisma.sql`
      SELECT "id"
      FROM "Session"
      WHERE "id" = ${initialSession.id}
      FOR UPDATE
    `,
  );

  const current = await tx.session.findUnique({
    where: {
      id: initialSession.id,
    },
    select: SESSION_AUTH_SELECT,
  });

  if (
    !current ||
    current.tokenHash !== expectedTokenHash ||
    current.userId !== userId ||
    !current.deviceAccount ||
    current.deviceAccount.id !== deviceAccountId ||
    current.deviceAccount.installationId !== installationId ||
    current.deviceAccount.slot !== slot ||
    classifySession(current, now) !== "VALID"
  ) {
    return null;
  }

  return current;
}

/**
 * Best-effort cookie cleanup after a committed change. A failure
 * (for example cookies not writable here) must not change the
 * outcome of an operation that is already committed.
 */
async function clearSlotCredentialsBestEffort(
  slot: AccountSlot,
): Promise<void> {
  try {
    await clearSessionTokenForSlot(slot);
  } catch {
    // Server state is authoritative.
  }
}

// --------------------------------------------------
// SWITCH ACCOUNT
// --------------------------------------------------

/**
 * Activates only an account that has a valid Session in the chosen
 * slot. The Session is re-validated inside a transaction. Never
 * falls back to another account.
 */
export async function switchAccount(
  slot: AccountSlot,
  now: Date = new Date(),
): Promise<boolean> {
  if (!isAccountSlot(slot)) {
    return false;
  }

  const slotSession = await getSessionForSlot(slot, now);

  if (!slotSession) {
    return false;
  }

  const sessionOptions = await prisma.$transaction(async (tx) => {
    const current = await lockAndValidateSlotSession(
      tx,
      slotSession.session,
      slotSession.tokenHash,
      slot,
      now,
    );

    if (!current) {
      return null;
    }

    return {
      remember: current.remember,
      absoluteExpiresAt: current.absoluteExpiresAt,
    };
  });

  if (!sessionOptions) {
    return false;
  }

  await setActiveSlot(slot, sessionOptions);

  return true;
}

// --------------------------------------------------
// LOGOUT CURRENT ACCOUNT
// --------------------------------------------------

/**
 * Revokes the Session of the active account. The DeviceAccount
 * remains and needs authentication to be used again.
 */
export async function logoutCurrentAccount(
  now: Date = new Date(),
): Promise<boolean> {
  const slot = await getActiveSlot();

  if (!slot) {
    return false;
  }

  const slotSession = await getSessionForSlot(slot, now);

  if (!slotSession) {
    await clearSlotCredentialsBestEffort(slot);
    return false;
  }

  const result = await prisma.$transaction(
    async (tx) => {
      const current = await lockAndValidateSlotSession(
        tx,
        slotSession.session,
        slotSession.tokenHash,
        slot,
        now,
      );

      if (!current || !current.deviceAccount) {
        return 0;
      }

      const revoked = await revokeSessionRows(
        {
          id: current.id,
          deviceAccountId: current.deviceAccount.id,
          userId: current.userId,
        },
        "USER_LOGOUT",
        now,
        tx,
      );

      if (revoked.count > 0) {
        await createAuthEvent(tx, {
          type: AuthEventType.LOGOUT,
          userId: current.userId,
          sessionId: current.id,
          installationId: current.deviceAccount.installationId,
        });
      }

      return revoked.count;
    },
    {
      maxWait: 10_000,
      timeout: 20_000,
    },
  );

  if (result > 0) {
    await clearSlotCredentialsBestEffort(slot);
  }

  return result > 0;
}

// --------------------------------------------------
// REMOVE ACCOUNT FROM INSTALLATION (OWN SESSION)
// --------------------------------------------------

/**
 * Removes the membership of an account that has a valid Session in
 * this slot.
 *
 * - The Session of that exact slot is re-validated in a transaction.
 *   A Session of another account or an Installation Proof alone
 *   cannot authorize this.
 * - All Sessions of the DeviceAccount are revoked centrally.
 * - Only that DeviceAccount is deleted; other slots are untouched.
 * - If the removed account was active, another valid account is
 *   activated when available; otherwise the active pointer is cleared. */

export async function removeDeviceAccount(
  slot: AccountSlot,
  now: Date = new Date(),
): Promise<boolean> {
  if (!isAccountSlot(slot)) {
    return false;
  }

  const activeSlot = await getActiveSlot();
  const slotSession = await getSessionForSlot(slot, now);

  if (!slotSession) {
    return false;
  }

  const result = await prisma.$transaction(async (tx) => {
    const current = await lockAndValidateSlotSession(
      tx,
      slotSession.session,
      slotSession.tokenHash,
      slot,
      now,
    );

    if (!current || !current.deviceAccount) {
      return false;
    }

    const deviceAccount = current.deviceAccount;

    const revoked = await revokeSessionRows(
      {
        deviceAccountId: deviceAccount.id,
      },
      "ACCOUNT_REMOVED",
      now,
      tx,
    );

    await tx.deviceAccount.delete({
      where: {
        id: deviceAccount.id,
      },
    });

    await createAuthEvent(tx, {
      type: AuthEventType.ACCOUNT_REMOVED,
      userId: current.userId,
      sessionId: current.id,
      installationId: deviceAccount.installationId,
      meta: {
        slot,
        revokedSessionCount: revoked.count,
        removalMethod: "OWN_SESSION",
      },
    });

    return true;
  });

  if (!result) {
    return false;
  }

  await clearSlotCredentialsBestEffort(slot);

  // Only select a replacement when the removed account was active.
  if (activeSlot === slot) {
    let activated = false;

    for (const candidateSlot of ACCOUNT_SLOTS) {
      if (candidateSlot === slot) {
        continue;
      }

      try {
        if (await switchAccount(candidateSlot, now)) {
          activated = true;
          break;
        }
      } catch (error) {
        console.error(
          "Failed to activate replacement account:",
          error,
        );
      }
    }

    if (!activated) {
      try {
        await clearActiveSlot();
      } catch (error) {
        console.error(
          "Failed to clear active slot after account removal:",
          error,
        );
      }
    }
  }

  return true;
}


// --------------------------------------------------
// REMOVE LOGGED-OUT ACCOUNT FROM INSTALLATION
// --------------------------------------------------


type ParsedRemoveInput = {
  proof: string;
  installationId: string;
  userId: string;
  slot: AccountSlot;
  password: string;
};


function parseRemoveLoggedOutInput(
  input: RemoveLoggedOutDeviceAccountInput,
): ParsedRemoveInput | null {
  if (typeof input !== "object" || input === null) {
    return null;
  }

  const { proof, installationId, userId, slot, password } = input;

  if (!isWellFormedInstallationProof(proof)) {
    return null;
  }

  // Validate Installation ID after Proof validation.
  if (
    typeof installationId !== "string" ||
    installationId.trim().length === 0
  ) {
    return null;
  }

  if (
    typeof userId !== "string" ||
    !USER_ID_PATTERN.test(userId)
  ) {
    return null;
  }

  if (!isAccountSlot(slot)) {
    return null;
  }

  // Over-long values are rejected, never truncated.
  if (
    typeof password !== "string" ||
    password.length === 0 ||
    password.length > MAX_PASSWORD_INPUT_LENGTH
  ) {
    return null;
  }

  return {
    proof,
    installationId,
    userId,
    slot,
    password,
  };
}


type RemoveOutcome =
  | { kind: "REMOVED" }
  | { kind: "NOT_ELIGIBLE" }
  | { kind: "INVALID_CREDENTIALS"; installationId: string };

/**
 * Removes the membership of an account that has NO valid Session in
 * this Installation, after re-authentication with the password of
 * that exact account.
 *
 * Security model:
 * - The Installation is found by Proof INSIDE the transaction. The
 *   Proof alone never authorizes anything.
 * - No Session of another account is consulted or accepted.
 * - The DeviceAccount must match (Installation, User, Slot).
 * - The User row is locked BEFORE the password is read and
 *   compared, so a concurrent password change or account
 *   deactivation cannot slip past the check (TOCTOU).
 * - An account that still has a valid Session is refused here (use
 *   removeDeviceAccount).
 * - An account without a password cannot use this path.
 * - Sessions are revoked centrally and only this DeviceAccount is
 *   deleted.
 * - bcrypt.compare deliberately runs inside the locked transaction.
 *
 * Lock order: Installation -> DeviceAccount -> User -> Session.
 *
 * MUST BE DONE BY THE FUTURE ROUTE HANDLER / SERVER ACTION:
 * - rate limiting BEFORE this call (see integration notes),
 * - one identical generic response for every failure reason,
 * - never returning `reason` to the client.
 */
export async function removeLoggedOutDeviceAccount(
  input: RemoveLoggedOutDeviceAccountInput,
  now: Date = new Date(),
): Promise<RemoveLoggedOutDeviceAccountResult> {
  const parsed = parseRemoveLoggedOutInput(input);

  if (!parsed) {
    return { removed: false, reason: "INVALID_INPUT" };
  }

  const {
    proof,
    installationId: expectedInstallationId,
    userId,
    slot,
    password,
  } = parsed;

  const proofHash = hashInstallationProof(proof);

  const outcome: RemoveOutcome = await prisma.$transaction(
    async (tx): Promise<RemoveOutcome> => {
      // 1. Installation (the Proof and Installation ID
      // are validated together in this transaction).
      const installationRows = await tx.$queryRaw<
        Array<{ id: string }>
      >(
        Prisma.sql`
          SELECT "id"
          FROM "ClientInstallation"
          WHERE
            "id" = ${expectedInstallationId}
            AND "proofHash" = ${proofHash}
            AND "revokedAt" IS NULL
          FOR UPDATE
        `,
      );

      if (installationRows.length === 0) {
        return { kind: "NOT_ELIGIBLE" };
      }

      const installationId = installationRows[0]!.id;

      // 2. DeviceAccount
      const deviceAccountRows = await tx.$queryRaw<
        Array<{ id: string }>
      >(
        Prisma.sql`
          SELECT "id"
          FROM "DeviceAccount"
          WHERE
            "installationId" = ${installationId}
            AND "userId" = ${userId}
            AND "slot" = ${slot}::"AccountSlot"
          FOR UPDATE
        `,
      );

      if (deviceAccountRows.length === 0) {
        return { kind: "NOT_ELIGIBLE" };
      }

      const deviceAccountId = deviceAccountRows[0]!.id;

      // 3. User
      const userRows = await tx.$queryRaw<
        Array<{ id: string }>
      >(
        Prisma.sql`
          SELECT "id"
          FROM "User"
          WHERE
            "id" = ${userId}
            AND "deletedAt" IS NULL
          FOR UPDATE
        `,
      );

      if (userRows.length === 0) {
        return { kind: "NOT_ELIGIBLE" };
      }

      const user = await tx.user.findUnique({
        where: {
          id: userId,
        },
        select: {
          passwordHash: true,
          tokenVersion: true,
        },
      });

      // Accounts without a password cannot use this path.
      if (!user?.passwordHash) {
        return { kind: "NOT_ELIGIBLE" };
      }

      // The account must be logged out.
      const activeSession = await tx.session.findFirst({
        where: {
          deviceAccountId,
          userId,
          revokedAt: null,
          expiresAt: { gt: now },
          absoluteExpiresAt: { gt: now },
          tokenVersion: user.tokenVersion,
        },
        select: {
          id: true,
        },
      });

      if (activeSession) {
        return { kind: "NOT_ELIGIBLE" };
      }

      // Password of the exact account being removed.
      const passwordMatches = await bcrypt.compare(
        password,
        user.passwordHash,
      );

      if (!passwordMatches) {
        return { kind: "INVALID_CREDENTIALS", installationId };
      }

      // 4. Revoke all Sessions belonging to this membership.
      const revoked = await revokeSessionRows(
        {
          deviceAccountId,
        },
        "ACCOUNT_REMOVED",
        now,
        tx,
      );

      // 5. Delete only this DeviceAccount.
      await tx.deviceAccount.delete({
        where: {
          id: deviceAccountId,
        },
      });

      // There is no requesting Session, so sessionId is
      // intentionally omitted.
      await createAuthEvent(tx, {
        type: AuthEventType.ACCOUNT_REMOVED,
        userId,
        installationId,
        meta: {
          slot,
          revokedSessionCount: revoked.count,
          removalMethod: "PASSWORD_REAUTHENTICATION",
        },
      });

      return { kind: "REMOVED" };
    },
  );

  if (outcome.kind === "NOT_ELIGIBLE") {
    return { removed: false, reason: "NOT_ELIGIBLE" };
  }

  if (outcome.kind === "INVALID_CREDENTIALS") {
    // Best-effort failure audit AFTER the transaction.
    const context = await getClientContext().catch(() => null);

    try {
      await logAuthEvent({
        type: AuthEventType.LOGIN_FAILED,
        userId,
        installationId: outcome.installationId,
        ip: context?.ip ?? null,
        uaHash: context?.uaHash ?? null,
        deviceId: context?.deviceId ?? null,
        meta: {
          context: "LOGGED_OUT_ACCOUNT_REMOVAL",
          slot,
        },
      });
    } catch (error) {
      console.error(
        "Failed to log account removal failure:",
        error,
      );
    }

    return { removed: false, reason: "INVALID_CREDENTIALS" };
  }

  // Cookie cleanup only after commit; the pointer is not touched.
  await clearSlotCredentialsBestEffort(slot);

  return { removed: true };
}


// --------------------------------------------------
// LOGOUT ALL ACCOUNTS
// --------------------------------------------------

/**
 * Logs out of every account of this Installation.
 *
 * - The requesting Session (active slot) is re-validated INSIDE the
 *   transaction, after every parent lock is held.
 * - All Sessions of the Installation are revoked centrally.
 * - All DeviceAccounts of the Installation are deleted.
 * - The Installation itself is revoked.
 * - Local cookies are cleared (best effort) after commit.
 *
 * Lock order (canonical, covering every row this operation touches):
 *
 *   1. ClientInstallation
 *   2. ALL DeviceAccounts of the Installation, ORDER BY id
 *   3. ALL Users of those DeviceAccounts, ORDER BY id
 *   4. ALL Sessions of those DeviceAccounts, ORDER BY id
 *
 * Only rows actually returned by the locking queries count as
 * locked. If the requesting Session, or any required parent row, is
 * missing or inconsistent, nothing is revoked or deleted.
 *
 * lockAndValidateSlotSession() is intentionally NOT used here: it
 * locks only the requester's own chain, which would leave the other
 * DeviceAccounts and Users of the Installation unlocked while they
 * are revoked and deleted.
 */
export async function logoutAllAccounts(
  now: Date = new Date(),
): Promise<boolean> {
  const activeSlot = await getActiveSlot();

  if (!activeSlot) {
    return false;
  }

  const slotSession = await getSessionForSlot(
    activeSlot,
    now,
  );

  if (!slotSession) {
    return false;
  }

  let result: boolean;

  try {
    result = await prisma.$transaction(
      async (tx): Promise<boolean> => {
        const initial = slotSession.session;
        const initialDeviceAccount = initial.deviceAccount;

        if (!initialDeviceAccount) {
          return false;
        }

        const installationId =
          initialDeviceAccount.installationId;
        const requesterDeviceAccountId =
          initialDeviceAccount.id;
        const requesterUserId = initial.userId;

        // 1. Installation
        const installationRows = await tx.$queryRaw<
          Array<{ id: string }>
        >(
          Prisma.sql`
            SELECT "id"
            FROM "ClientInstallation"
            WHERE
              "id" = ${installationId}
              AND "revokedAt" IS NULL
            FOR UPDATE
          `,
        );

        if (
          installationRows.length !== 1 ||
          installationRows[0]!.id !== installationId
        ) {
          return false;
        }

        // 2. ALL DeviceAccounts of the Installation
        const deviceAccountRows = await tx.$queryRaw<
          Array<{ id: string; userId: string; slot: string }>
        >(
          Prisma.sql`
            SELECT "id", "userId", "slot"
            FROM "DeviceAccount"
            WHERE "installationId" = ${installationId}
            ORDER BY "id"
            FOR UPDATE
          `,
        );

        const deviceAccountsById = new Map<
          string,
          { userId: string; slot: string }
        >();

        for (const row of deviceAccountRows) {
          deviceAccountsById.set(row.id, {
            userId: row.userId,
            slot: row.slot,
          });
        }

        const requesterDeviceAccount = deviceAccountsById.get(
          requesterDeviceAccountId,
        );

        if (
          !requesterDeviceAccount ||
          requesterDeviceAccount.userId !== requesterUserId ||
          requesterDeviceAccount.slot !== activeSlot
        ) {
          return false;
        }

        const deviceAccountIds = [...deviceAccountsById.keys()];

        // 3. ALL Users of those DeviceAccounts (deleted users are
        //    locked too: their Sessions must still be revoked).
        const userIdsToLock = [
          ...new Set(
            deviceAccountRows.map((row) => row.userId),
          ),
        ];

        const userRows = await tx.$queryRaw<
          Array<{ id: string }>
        >(
          Prisma.sql`
            SELECT "id"
            FROM "User"
            WHERE "id" IN (${Prisma.join(userIdsToLock)})
            ORDER BY "id"
            FOR UPDATE
          `,
        );

        const lockedUserIds = new Set(
          userRows.map((row) => row.id),
        );

        if (
          !userIdsToLock.every((id) => lockedUserIds.has(id))
        ) {
          return false;
        }

        // 4. ALL Sessions of those DeviceAccounts
        const sessionRows = await tx.$queryRaw<
          Array<{ id: string }>
        >(
          Prisma.sql`
            SELECT "id"
            FROM "Session"
            WHERE "deviceAccountId" IN (${Prisma.join(deviceAccountIds)})
            ORDER BY "id"
            FOR UPDATE
          `,
        );

        const lockedSessionIds = new Set(
          sessionRows.map((row) => row.id),
        );

        if (!lockedSessionIds.has(initial.id)) {
          return false;
        }

        // Re-read the Sessions of the Installation after all locks
        // are held. Every one must be locked and must belong to
        // the same User as its DeviceAccount (which is locked).
        const installationSessions = await tx.session.findMany({
          where: {
            deviceAccountId: { in: deviceAccountIds },
          },
          select: {
            id: true,
            userId: true,
            deviceAccountId: true,
          },
          orderBy: { id: "asc" },
        });

        for (const candidate of installationSessions) {
          if (!lockedSessionIds.has(candidate.id)) {
            return false;
          }

          const owner =
            candidate.deviceAccountId === null
              ? undefined
              : deviceAccountsById.get(candidate.deviceAccountId);

          if (
            !owner ||
            owner.userId !== candidate.userId ||
            !lockedUserIds.has(candidate.userId)
          ) {
            return false;
          }
        }

        // Re-read and validate the requesting Session.
        const current = await tx.session.findUnique({
          where: { id: initial.id },
          select: SESSION_AUTH_SELECT,
        });

        if (
          !current ||
          current.tokenHash !== slotSession.tokenHash ||
          current.userId !== requesterUserId ||
          !current.deviceAccount ||
          current.deviceAccount.id !== requesterDeviceAccountId ||
          current.deviceAccount.installationId !== installationId ||
          current.deviceAccount.slot !== activeSlot ||
          classifySession(current, now) !== "VALID"
        ) {
          return false;
        }

        // Revoke exactly the validated and locked Sessions of this
        // Installation.
        const sessionIds = installationSessions.map(
          (candidate) => candidate.id,
        );

        const revoked = await revokeSessionRows(
          {
            deviceAccount: {
              installationId,
            },
            id: { in: sessionIds },
          },
          "INSTALLATION_REVOKED",
          now,
          tx,
        );

        const deleted = await tx.deviceAccount.deleteMany({
          where: {
            id: { in: deviceAccountIds },
            installationId,
          },
        });

        // Under the held locks this cannot differ. If it does,
        // roll everything back.
        if (deleted.count !== deviceAccountIds.length) {
          throw new TransactionAbort();
        }

        await tx.clientInstallation.update({
          where: {
            id: installationId,
          },
          data: {
            revokedAt: now,
            revokedReason: "USER_LOGOUT_ALL",
            lastSeenAt: now,
          },
        });

        await createAuthEvent(tx, {
          type: AuthEventType.INSTALLATION_REVOKED,
          userId: current.userId,
          sessionId: current.id,
          installationId,
          meta: {
            reason: "USER_LOGOUT_ALL",
            revokedSessionCount: revoked.count,
          },
        });

        await createAuthEvent(tx, {
          type: AuthEventType.SESSIONS_REVOKED_ALL,
          userId: current.userId,
          sessionId: current.id,
          installationId,
          meta: {
            revokedSessionCount: revoked.count,
          },
        });

        return true;
      },
    );
  } catch (error) {
    if (error instanceof TransactionAbort) {
      return false;
    }

    throw error;
  }

  if (!result) {
    return false;
  }

  try {
    await clearAllInstallationCookies();
  } catch {
    // Server state is authoritative; stale cookies are rejected on
    // the next request.
  }

  return true;
}