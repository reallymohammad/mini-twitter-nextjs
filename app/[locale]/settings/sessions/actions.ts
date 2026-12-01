"use server";

import { AuthEventType, Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import {
  getActiveSession,
  getSessionCookiePayload,
  hashToken,
  removeAccountSession,
  removeAccountSessionFromCookie,
} from "@/lib/session";

const SUPPORTED_LOCALES = new Set(["fa", "ar", "en"]);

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

async function requireActiveSession() {
  const session = await getActiveSession();

  if (!session || session.user.deletedAt) {
    throw new Error("UNAUTHENTICATED");
  }

  return session;
}

function revalidateSessionsPage(locale: string): void {
  revalidatePath(`/${locale}/settings/sessions`);
}

/**
 * ثبت AuthEvent نباید عملیات revoke را خراب کند.
 * در عین حال خطا در لاگ سرور ثبت می‌شود تا قابل‌ردیابی باشد.
 */
async function logAuthEvent(
  data: Prisma.AuthEventUncheckedCreateInput,
): Promise<void> {
  try {
    await prisma.authEvent.create({ data });
  } catch (error) {
    console.error("Failed to create session AuthEvent:", error);
  }
}

/**
 * فعلاً فقط ترجیح کاربر را در دیتابیس ذخیره می‌کند.
 * ارسال هشدار ایمیلی در این اکشن انجام نمی‌شود.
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

export async function revokeSession(
  sessionId: string,
  locale: string,
): Promise<{ success: true }> {
  assertValidLocale(locale);
  assertValidId(sessionId);

  const activeSession = await requireActiveSession();

  if (sessionId === activeSession.id) {
    throw new Error("CANNOT_REVOKE_ACTIVE_SESSION");
  }

  const target = await prisma.session.findFirst({
    where: {
      id: sessionId,
      userId: activeSession.userId,
      revokedAt: null,
    },
    select: {
      id: true,
      userId: true,
      tokenHash: true,
    },
  });

  if (!target) {
    throw new Error("SESSION_NOT_FOUND");
  }

  const revokedAt = new Date();

  const result = await prisma.session.updateMany({
    where: {
      id: target.id,
      userId: activeSession.userId,
      revokedAt: null,
    },
    data: {
      revokedAt,
      revokedReason: "USER_REVOKED",
    },
  });

  // ممکن است درخواست دیگری هم‌زمان همین نشست را لغو کرده باشد.
  if (result.count !== 1) {
    throw new Error("SESSION_NOT_FOUND");
  }

  await logAuthEvent({
    type: AuthEventType.SESSION_REVOKED,
    userId: activeSession.userId,
    sessionId: target.id,
    meta: {
      reason: "user_revoked",
      revokedAt: revokedAt.toISOString(),
      actorSessionId: activeSession.id,
    },
  });

  const payload = await getSessionCookiePayload();

  const localEntry = payload?.accounts.find(
    (entry) =>
      entry.sessionId === target.id &&
      entry.userId === target.userId &&
      hashToken(entry.token) === target.tokenHash,
  );

  if (localEntry) {
    // Session قبلاً در همین اکشن revoke شده است؛ فقط کوکی پاک می‌شود.
    await removeAccountSessionFromCookie(localEntry.sessionId);
  }

  revalidateSessionsPage(locale);

  return { success: true };
}

export async function revokeAllOtherSessions(
  locale: string,
): Promise<{ success: true }> {
  assertValidLocale(locale);

  const activeSession = await requireActiveSession();
  const payload = await getSessionCookiePayload();

  const entries = (payload?.accounts ?? []).filter(
    (entry) =>
      entry.userId === activeSession.userId &&
      entry.sessionId !== activeSession.id &&
      typeof entry.token === "string" &&
      entry.token.length > 0,
  );

  const localSessions =
    entries.length > 0
      ? await prisma.session.findMany({
          where: {
            userId: activeSession.userId,
            id: {
              in: entries.map((entry) => entry.sessionId),
            },
          },
          select: {
            id: true,
            tokenHash: true,
          },
        })
      : [];

  const tokenHashBySessionId = new Map(
    localSessions.map((session) => [session.id, session.tokenHash]),
  );

  const revokedAt = new Date();

  const result = await prisma.session.updateMany({
    where: {
      userId: activeSession.userId,
      id: {
        not: activeSession.id,
      },
      revokedAt: null,
    },
    data: {
      revokedAt,
      revokedReason: "USER_REVOKED_OTHER_SESSIONS",
    },
  });

  await logAuthEvent({
    type: AuthEventType.SESSIONS_REVOKED_ALL,
    userId: activeSession.userId,
    sessionId: activeSession.id,
    meta: {
      reason: "user_revoked_other_sessions",
      revokedCount: result.count,
      revokedAt: revokedAt.toISOString(),
    },
  });

  for (const entry of entries) {
    const expectedTokenHash = tokenHashBySessionId.get(entry.sessionId);

    if (
      expectedTokenHash !== undefined &&
      expectedTokenHash === hashToken(entry.token)
    ) {
      // Session قبلاً با updateMany لغو شده است؛ فقط ورودی کوکی پاک می‌شود.
      await removeAccountSessionFromCookie(entry.sessionId);
    }
  }

  revalidateSessionsPage(locale);

  return { success: true };
}

/**
 * accountUserId شناسه User است، نه شناسه Session.
 *
 * این عملیات نشست‌های تأییدشدهٔ همین حساب را در کوکی همین دستگاه
 * Logout و revoke می‌کند، ولی نشست‌های آن حساب را روی دستگاه‌های
 * دیگر تغییر نمی‌دهد.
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

  const payload = await getSessionCookiePayload();

  const entries = (payload?.accounts ?? []).filter(
    (entry) =>
      entry.userId === accountUserId &&
      typeof entry.token === "string" &&
      entry.token.length > 0,
  );

  if (entries.length === 0) {
    throw new Error("ACCOUNT_SESSION_NOT_FOUND");
  }

  const sessions = await prisma.session.findMany({
    where: {
      userId: accountUserId,
      id: {
        in: entries.map((entry) => entry.sessionId),
      },
    },
    select: {
      id: true,
      tokenHash: true,
    },
  });

  const tokenHashBySessionId = new Map(
    sessions.map((session) => [session.id, session.tokenHash]),
  );

  const verifiedEntries = entries.filter((entry) => {
    const expectedTokenHash = tokenHashBySessionId.get(entry.sessionId);

    return (
      expectedTokenHash !== undefined &&
      expectedTokenHash === hashToken(entry.token)
    );
  });

  if (verifiedEntries.length === 0) {
    throw new Error("ACCOUNT_SESSION_NOT_FOUND");
  }

  for (const entry of verifiedEntries) {
    // این عملیات Logout واقعی است، بنابراین LOGOUT باید ثبت شود.
    await removeAccountSession(entry.sessionId);
  }

  revalidateSessionsPage(locale);

  return { success: true };
}
