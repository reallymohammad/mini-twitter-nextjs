
"use server";
import bcrypt from "bcryptjs";
import { AuthEventType, Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { extractTrustedIp } from "@/lib/clientIp";
import { prisma } from "@/lib/prisma";
import {
  createAuthEvent,
  getSessionTokenForSlot,
  hashToken,
  isWellFormedToken,
  removeDeviceAccount,
  resolveActiveSession,
  revokeSessionRows,
} from "@/lib/session";

import type { ValidatedSession } from "@/lib/session";

import {
  hashRateLimitKey,
  getRetryAfterSeconds,
  removeLoggedOutAccountIpRateLimit,
  removeLoggedOutAccountRateLimit,
  sessionPasswordIpRateLimit,
sessionPasswordAccountRateLimit,
} from "@/lib/rateLimit";

import {
  getInstallationProof,
  removeLoggedOutDeviceAccount,
  listInstallationAccounts,
} from "@/lib/session";

const SUPPORTED_LOCALES = new Set(["fa", "ar", "en"]);
const MAX_LOCK_PLAN_ATTEMPTS = 3;

function assertValidLocale(locale: string): void {
  if (!SUPPORTED_LOCALES.has(locale)) {
    throw new Error("INVALID_LOCALE");
  }
}

function assertValidId(id: string): void {
  if (typeof id !== "string" || id.trim().length === 0) {
    throw new Error("INVALID_ID");
  }
}

function revalidateSessionsPage(locale: string): void {
  revalidatePath(`/${locale}`, "layout");
}

async function requireActiveSession(): Promise<ValidatedSession> {
  const auth = await resolveActiveSession();

  switch (auth.status) {
    case "AUTHENTICATED":
      return auth.session;

    case "ROTATION_IN_PROGRESS":
      throw new Error("SESSION_ROTATION_IN_PROGRESS");

    case "INSTALLATION_CONFLICT":
      throw new Error("INSTALLATION_CONFLICT");

    case "UNAUTHENTICATED":
    case "REAUTH_REQUIRED":
      throw new Error("UNAUTHENTICATED");
  }
}

const ACTION_AUTH_SELECT = {
  id: true,
  userId: true,
  deviceAccountId: true,
  tokenHash: true,
  tokenVersion: true,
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

const SESSION_LOCK_SELECT = {
  id: true,
  userId: true,
  deviceAccountId: true,
  revokedAt: true,
  deviceAccount: {
    select: {
      id: true,
      userId: true,
      installationId: true,
    },
  },
} satisfies Prisma.SessionSelect;

type SessionLockRef = Prisma.SessionGetPayload<{
  select: typeof SESSION_LOCK_SELECT;
}>;

class LockPlanChangedError extends Error {
  constructor() {
    super("SESSION_LOCK_PLAN_CHANGED");
    this.name = "LockPlanChangedError";
  }
}

function uniqueSorted(ids: string[]): string[] {
  return [...new Set(ids)].sort();
}

async function lockInstallations(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<Set<string>> {
  const sorted = uniqueSorted(ids);
  if (sorted.length === 0) return new Set();

  const rows = await tx.$queryRaw<Array<{ id: string }>>(
    Prisma.sql`
      SELECT "id"
      FROM "ClientInstallation"
      WHERE "id" IN (${Prisma.join(sorted)})
      ORDER BY "id"
      FOR UPDATE
    `,
  );

  return new Set(rows.map((row) => row.id));
}

async function lockDeviceAccounts(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<Set<string>> {
  const sorted = uniqueSorted(ids);
  if (sorted.length === 0) return new Set();

  const rows = await tx.$queryRaw<Array<{ id: string }>>(
    Prisma.sql`
      SELECT "id"
      FROM "DeviceAccount"
      WHERE "id" IN (${Prisma.join(sorted)})
      ORDER BY "id"
      FOR UPDATE
    `,
  );

  return new Set(rows.map((row) => row.id));
}

async function lockUsers(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<Set<string>> {
  const sorted = uniqueSorted(ids);
  if (sorted.length === 0) return new Set();

  const rows = await tx.$queryRaw<Array<{ id: string }>>(
    Prisma.sql`
      SELECT "id"
      FROM "User"
      WHERE "id" IN (${Prisma.join(sorted)})
      ORDER BY "id"
      FOR UPDATE
    `,
  );

  return new Set(rows.map((row) => row.id));
}

async function lockSessions(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<Set<string>> {
  const sorted = uniqueSorted(ids);
  if (sorted.length === 0) return new Set();

  const rows = await tx.$queryRaw<Array<{ id: string }>>(
    Prisma.sql`
      SELECT "id"
      FROM "Session"
      WHERE "id" IN (${Prisma.join(sorted)})
      ORDER BY "id"
      FOR UPDATE
    `,
  );

  return new Set(rows.map((row) => row.id));
}

async function getActiveTokenHash(
  activeSession: ValidatedSession,
): Promise<string> {
  const token = await getSessionTokenForSlot(activeSession.slot);

  if (!isWellFormedToken(token)) {
    throw new Error("UNAUTHENTICATED");
  }

  return hashToken(token);
}


async function verifyCurrentAccountPassword(
  password: string,
  activeSession: ValidatedSession,
): Promise<string> {
  if (
    typeof password !== "string" ||
    password.length === 0
  ) {
    throw new Error("INVALID_PASSWORD");
  }

  const requestHeaders = await headers();
  const ip = extractTrustedIp(requestHeaders);

  if (!ip) {
    throw new Error("RATE_LIMIT_UNAVAILABLE");
  }

  let ipLimit;
  let accountLimit;

  try {
    ipLimit = await sessionPasswordIpRateLimit.limit(
      hashRateLimitKey(ip),
    );

    if (!ipLimit.success) {
      throw new Error("PASSWORD_RATE_LIMITED");
    }

    accountLimit = await sessionPasswordAccountRateLimit.limit(
      hashRateLimitKey(
        `session-password:${activeSession.userId}`,
      ),
    );
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "PASSWORD_RATE_LIMITED"
    ) {
      throw error;
    }

    throw new Error("RATE_LIMIT_UNAVAILABLE");
  }

  if (!accountLimit.success) {
    throw new Error("PASSWORD_RATE_LIMITED");
  }

  const user = await prisma.user.findUnique({
    where: {
      id: activeSession.userId,
    },
    select: {
      passwordHash: true,
      deletedAt: true,
    },
  });

  if (!user || user.deletedAt !== null || !user.passwordHash) {
    throw new Error("INVALID_PASSWORD");
  }

  const matches = await bcrypt.compare(
    password,
    user.passwordHash,
  );

  if (!matches) {
    throw new Error("INVALID_PASSWORD");
  }

  return user.passwordHash;
}


async function assertPasswordHashUnchanged(
  tx: Prisma.TransactionClient,
  userId: string,
  verifiedPasswordHash: string,
): Promise<void> {
  const user = await tx.user.findUnique({
    where: {
      id: userId,
    },
    select: {
      passwordHash: true,
      deletedAt: true,
    },
  });

  if (
    !user ||
    user.deletedAt !== null ||
    user.passwordHash !== verifiedPasswordHash
  ) {
    throw new Error("PASSWORD_CHANGED");
  }
}

/**
 * باید پس از قفل Installation، DeviceAccount، User و Session اجرا شود.
 */
async function assertActiveSessionInTransaction(
  tx: Prisma.TransactionClient,
  activeSession: ValidatedSession,
  activeTokenHash: string,
  now: Date,
): Promise<void> {
  const current = await tx.session.findUnique({
    where: {
      id: activeSession.id,
    },
    select: ACTION_AUTH_SELECT,
  });

  const deviceAccount = current?.deviceAccount;

  if (
    !current ||
    !deviceAccount ||
    current.tokenHash !== activeTokenHash ||
    current.userId !== activeSession.userId ||
    current.deviceAccountId !== activeSession.deviceAccountId ||
    deviceAccount.id !== activeSession.deviceAccountId ||
    deviceAccount.userId !== activeSession.userId ||
    deviceAccount.installationId !== activeSession.installationId ||
    deviceAccount.slot !== activeSession.slot ||
    deviceAccount.installation.id !== activeSession.installationId ||
    deviceAccount.installation.revokedAt !== null ||
    current.revokedAt !== null ||
    current.expiresAt <= now ||
    current.absoluteExpiresAt <= now ||
    current.user.deletedAt !== null ||
    current.tokenVersion !== current.user.tokenVersion
  ) {
    throw new Error("SESSION_STATE_CHANGED");
  }
}

function getParentIds(
  sessions: SessionLockRef[],
  activeSession: ValidatedSession,
) {
  const installationIds = [
    activeSession.installationId,
    ...sessions.flatMap((session) =>
      session.deviceAccount
        ? [session.deviceAccount.installationId]
        : [],
    ),
  ];

  const deviceAccountIds = [
    activeSession.deviceAccountId,
    ...sessions.flatMap((session) =>
      session.deviceAccount ? [session.deviceAccount.id] : [],
    ),
  ];

  const userIds = [
    activeSession.userId,
    ...sessions.flatMap((session) =>
      session.deviceAccount ? [session.deviceAccount.userId] : [],
    ),
  ];

  return {
    installationIds: uniqueSorted(installationIds),
    deviceAccountIds: uniqueSorted(deviceAccountIds),
    userIds: uniqueSorted(userIds),
  };
}

function isCoveredByLockPlan(
  freshSessions: SessionLockRef[],
  plannedSessions: SessionLockRef[],
  acquiredInstallations: Set<string>,
  acquiredDeviceAccounts: Set<string>,
  acquiredUsers: Set<string>,
  lockedSessions: Set<string>,
): boolean {
  const plannedByDeviceAccount = new Map(
    plannedSessions
      .filter(
        (
          session,
        ): session is SessionLockRef & {
          deviceAccount: NonNullable<SessionLockRef["deviceAccount"]>;
        } => session.deviceAccount !== null,
      )
      .map((session) => [
        session.deviceAccount.id,
        {
          installationId: session.deviceAccount.installationId,
          userId: session.deviceAccount.userId,
        },
      ]),
  );

  return freshSessions.every((session) => {
    if (!lockedSessions.has(session.id)) {
      return false;
    }

    if (!acquiredUsers.has(session.userId)) {
      return false;
    }

    if (session.deviceAccountId === null) {
      return session.deviceAccount === null;
    }

    if (!session.deviceAccount) {
      return false;
    }

    if (session.userId !== session.deviceAccount.userId) {
      return false;
    }

    const planned = plannedByDeviceAccount.get(
      session.deviceAccountId,
    );

    return (
      planned !== undefined &&
      planned.installationId ===
        session.deviceAccount.installationId &&
      planned.userId === session.deviceAccount.userId &&
      acquiredDeviceAccounts.has(session.deviceAccountId) &&
      acquiredInstallations.has(
        session.deviceAccount.installationId,
      ) &&
      acquiredUsers.has(session.deviceAccount.userId)
    );
  });
}

/**
 * ذخیره ترجیح هشدار ورود.
 */
export async function setLoginAlerts(
  enabled: boolean,
  locale: string,
): Promise<{ success: true }> {
  assertValidLocale(locale);

  if (typeof enabled !== "boolean") {
    throw new Error("INVALID_LOGIN_ALERTS_VALUE");
  }

  const activeSession = await requireActiveSession();

  await prisma.userSecuritySettings.upsert({
    where: {
      userId: activeSession.userId,
    },
    create: {
      userId: activeSession.userId,
      loginAlerts: enabled,
    },
    update: {
      loginAlerts: enabled,
    },
  });

  revalidateSessionsPage(locale);

  return { success: true };
}

/**
 * لغو یک Session متعلق به کاربر فعلی.
 *
 * ترتیب قفل:
 * Installation -> DeviceAccount -> User -> Session
 */
export async function revokeSession(
  sessionId: string,
  password: string,
  locale: string,
): Promise<{ success: true }> {
  assertValidLocale(locale);
  assertValidId(sessionId);

  const activeSession = await requireActiveSession();
const verifiedPasswordHash =
  await verifyCurrentAccountPassword(password, activeSession);
  if (sessionId === activeSession.id) {
    throw new Error("CANNOT_REVOKE_ACTIVE_SESSION");
  }

  const activeTokenHash = await getActiveTokenHash(activeSession);

  const target = await prisma.session.findFirst({
    where: {
      id: sessionId,
      userId: activeSession.userId,
      revokedAt: null,
    },
    select: SESSION_LOCK_SELECT,
  });

  if (
    !target ||
    !target.deviceAccount ||
    target.deviceAccount.userId !== target.userId
  ) {
    throw new Error("SESSION_NOT_FOUND");
  }

  // پس از این بررسی، مقدار غیر null را خارج از callback نگه می‌داریم.
  const targetDeviceAccount = target.deviceAccount;

  const installationIds = uniqueSorted([
    activeSession.installationId,
    targetDeviceAccount.installationId,
  ]);

  const deviceAccountIds = uniqueSorted([
    activeSession.deviceAccountId,
    targetDeviceAccount.id,
  ]);

  const userIds = uniqueSorted([
    activeSession.userId,
    target.userId,
    targetDeviceAccount.userId,
  ]);

  const sessionIds = uniqueSorted([
    activeSession.id,
    target.id,
  ]);

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    const lockedInstallations = await lockInstallations(
      tx,
      installationIds,
    );

    const lockedDeviceAccounts = await lockDeviceAccounts(
      tx,
      deviceAccountIds,
    );

    const lockedUsers = await lockUsers(tx, userIds);

    const lockedSessions = await lockSessions(tx, sessionIds);

    if (
      installationIds.some((id) => !lockedInstallations.has(id)) ||
      deviceAccountIds.some((id) => !lockedDeviceAccounts.has(id)) ||
      userIds.some((id) => !lockedUsers.has(id)) ||
      sessionIds.some((id) => !lockedSessions.has(id))
    ) {
      throw new Error("SESSION_STATE_CHANGED");
    }
await assertPasswordHashUnchanged(
  tx,
  activeSession.userId,
  verifiedPasswordHash,
);
    await assertActiveSessionInTransaction(
      tx,
      activeSession,
      activeTokenHash,
      now,
    );

    const freshTarget = await tx.session.findUnique({
      where: {
        id: target.id,
      },
      select: SESSION_LOCK_SELECT,
    });

    if (
      !freshTarget ||
      freshTarget.userId !== activeSession.userId ||
      freshTarget.id === activeSession.id ||
      freshTarget.revokedAt !== null ||
      freshTarget.deviceAccountId !== target.deviceAccountId ||
      !freshTarget.deviceAccount ||
      freshTarget.deviceAccount.id !== targetDeviceAccount.id ||
      freshTarget.deviceAccount.installationId !==
        targetDeviceAccount.installationId ||
      freshTarget.deviceAccount.userId !==
        targetDeviceAccount.userId
    ) {
      throw new Error("SESSION_NOT_FOUND");
    }

    const result = await revokeSessionRows(
      {
        id: freshTarget.id,
        userId: activeSession.userId,
      },
      "ADMIN_REVOCATION",
      now,
      tx,
    );

    if (result.count !== 1) {
      throw new Error("SESSION_NOT_FOUND");
    }

    await createAuthEvent(tx, {
      type: AuthEventType.SESSION_REVOKED,
      userId: activeSession.userId,
      sessionId: freshTarget.id,
      installationId: freshTarget.deviceAccount.installationId,
      meta: {
        reason: "USER_REVOKED_SESSION",
        actorSessionId: activeSession.id,
        revokedAt: now.toISOString(),
      },
    });
  });

  revalidateSessionsPage(locale);

  return { success: true };
}

/**
 * لغو تمام نشست‌های دیگر کاربر در تمام دستگاه‌ها.
 */
export async function revokeAllOtherSessions(
  password: string,
  locale: string,
): Promise<{ success: true }> {
  assertValidLocale(locale);

  const activeSession = await requireActiveSession();
  const verifiedPasswordHash =
  await verifyCurrentAccountPassword(password, activeSession);
  const activeTokenHash = await getActiveTokenHash(activeSession);

  for (
    let attempt = 1;
    attempt <= MAX_LOCK_PLAN_ATTEMPTS;
    attempt++
  ) {
    const discovered = await prisma.session.findMany({
      where: {
        userId: activeSession.userId,
        revokedAt: null,
      },
      select: SESSION_LOCK_SELECT,
      orderBy: {
        id: "asc",
      },
    });

    const plan = getParentIds(discovered, activeSession);
    const now = new Date();

    try {
      await prisma.$transaction(async (tx) => {
        const lockedInstallations = await lockInstallations(
          tx,
          plan.installationIds,
        );

        const lockedDeviceAccounts = await lockDeviceAccounts(
          tx,
          plan.deviceAccountIds,
        );

        const lockedUsers = await lockUsers(
          tx,
          plan.userIds,
        );

        const sessionRows = await tx.$queryRaw<
          Array<{ id: string }>
        >(
          Prisma.sql`
            SELECT "id"
            FROM "Session"
            WHERE "userId" = ${activeSession.userId}
            ORDER BY "id"
            FOR UPDATE
          `,
        );

        const lockedSessions = new Set(
          sessionRows.map((row) => row.id),
        );
await assertPasswordHashUnchanged(
  tx,
  activeSession.userId,
  verifiedPasswordHash,
);
        await assertActiveSessionInTransaction(
          tx,
          activeSession,
          activeTokenHash,
          now,
        );

        const freshSessions = await tx.session.findMany({
          where: {
            userId: activeSession.userId,
            revokedAt: null,
          },
          select: SESSION_LOCK_SELECT,
          orderBy: {
            id: "asc",
          },
        });

        if (
          !isCoveredByLockPlan(
            freshSessions,
            discovered,
            lockedInstallations,
            lockedDeviceAccounts,
            lockedUsers,
            lockedSessions,
          )
        ) {
          throw new LockPlanChangedError();
        }

        const result = await revokeSessionRows(
          {
            userId: activeSession.userId,
            id: {
              not: activeSession.id,
            },
          },
          "ADMIN_REVOCATION",
          now,
          tx,
        );

        await createAuthEvent(tx, {
          type: AuthEventType.SESSIONS_REVOKED_ALL,
          userId: activeSession.userId,
          sessionId: activeSession.id,
          installationId: activeSession.installationId,
          meta: {
            reason: "USER_REVOKED_OTHER_SESSIONS",
            revokedCount: result.count,
            revokedAt: now.toISOString(),
          },
        });
      });

      revalidateSessionsPage(locale);

      return { success: true };
    } catch (error) {
      if (error instanceof LockPlanChangedError) {
        if (attempt < MAX_LOCK_PLAN_ATTEMPTS) {
          continue;
        }

        throw new Error("SESSION_STATE_CHANGED");
      }

      throw error;
    }
  }

  throw new Error("SESSION_STATE_CHANGED");
}

/**
 * accountUserId شناسه User است، نه شناسه Session.
 */
export async function removeAccountFromDevice(
  accountUserId: string,
  locale: string,
): Promise<{ success: true }> {
  assertValidLocale(locale);
  assertValidId(accountUserId);

  const activeSession = await requireActiveSession();

  if (accountUserId === activeSession.userId) {
    throw new Error("CANNOT_REMOVE_ACTIVE_ACCOUNT");
  }

  const memberships = await listInstallationAccounts(
    activeSession.installationId,
  );

  const membership = memberships.find(
    (account) => account.userId === accountUserId,
  );

  if (!membership) {
    throw new Error("ACCOUNT_SESSION_NOT_FOUND");
  }

  
const removed = await removeDeviceAccount(membership.slot);

if (!removed) {
  throw new Error("ACCOUNT_REMOVAL_FAILED");
}

revalidateSessionsPage(locale);

return { success: true };

}


/**
 * حذف حساب خارج‌شده از دستگاه با رمز همان حساب.
 * خطاهای مربوط به واجد شرایط نبودن و رمز اشتباه یکسان هستند.
 */
export async function removeLoggedOutAccountFromDevice(
  accountUserId: string,
  slot: string,
  password: string,
  locale: string,
): Promise<{ success: true }> {
  assertValidLocale(locale);
  assertValidId(accountUserId);

  if (
    typeof slot !== "string" ||
    typeof password !== "string" ||
    password.length === 0
  ) {
    throw new Error("ACCOUNT_REMOVAL_FAILED");
  }

  const activeSession = await requireActiveSession();

  if (accountUserId === activeSession.userId) {
    throw new Error("ACCOUNT_REMOVAL_FAILED");
  }

  // استخراج IP از هدر مورد اعتماد
  const requestHeaders = await headers();
  const ip = extractTrustedIp(requestHeaders);

  if (!ip) {
    throw new Error("RATE_LIMIT_UNAVAILABLE");
  }

  // Rate Limit: ابتدا IP، سپس حساب مقصد
  let ipLimit;
  let accountLimit;

  try {
    ipLimit = await removeLoggedOutAccountIpRateLimit.limit(
      hashRateLimitKey(ip),
    );

    if (ipLimit.success) {
      accountLimit = await removeLoggedOutAccountRateLimit.limit(
        hashRateLimitKey(
          `logged-out-account-removal:${accountUserId}`,
        ),
      );
    }
  } catch {
    // در صورت اختلال Redis، حذف حساب مجاز نیست.
    throw new Error("RATE_LIMIT_UNAVAILABLE");
  }

  if (!ipLimit.success || !accountLimit?.success) {
    throw new Error("ACCOUNT_REMOVAL_RATE_LIMITED");
  }

  // Proof فقط از Cookie سمت سرور خوانده می‌شود.
  const proof = await getInstallationProof();

  if (!proof) {
    throw new Error("ACCOUNT_REMOVAL_FAILED");
  }

  const result = await removeLoggedOutDeviceAccount({
    proof,
    installationId: activeSession.installationId,
    userId: accountUserId,
    slot,
    password,
  });

  if (!result.removed) {
    // عمداً دلیل واقعی شکست به کلاینت اعلام نمی‌شود.
    throw new Error("ACCOUNT_REMOVAL_FAILED");
  }

  revalidateSessionsPage(locale);

  return { success: true };
}
