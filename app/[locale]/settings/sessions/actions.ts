"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  getActiveSession,
  getSessionCookiePayload,
  hashToken,
  removeAccountSession,
} from "@/lib/session";

const SUPPORTED_LOCALES = new Set(["fa", "ar", "en"]);

function assertValidLocale(locale: string): void {
  if (!SUPPORTED_LOCALES.has(locale)) {
    throw new Error("INVALID_LOCALE");
  }
}

function assertValidId(id: string): void {
  if (!id || typeof id !== "string") {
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
      tokenHash: true,
    },
  });

  if (!target) {
    throw new Error("SESSION_NOT_FOUND");
  }

  const result = await prisma.session.updateMany({
    where: {
      id: target.id,
      userId: activeSession.userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
      revokedReason: "USER_REVOKED",
    },
  });

  // ممکن است درخواست دیگری هم‌زمان همین نشست را لغو کرده باشد.
  if (result.count !== 1) {
    throw new Error("SESSION_NOT_FOUND");
  }

  const payload = await getSessionCookiePayload();

  const localEntry = payload?.accounts.find(
    (entry) =>
      entry.sessionId === target.id &&
      entry.userId === activeSession.userId &&
      typeof entry.token === "string" &&
      hashToken(entry.token) === target.tokenHash,
  );

  if (localEntry) {
    await removeAccountSession(localEntry.sessionId);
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
      typeof entry.token === "string",
  );

  // پیش از لغو نشست‌ها، توکن‌های معتبر همین دستگاه را شناسایی می‌کنیم.
  const localSessions = entries.length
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

  await prisma.session.updateMany({
    where: {
      userId: activeSession.userId,
      id: {
        not: activeSession.id,
      },
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
      revokedReason: "USER_REVOKED_OTHER_SESSIONS",
    },
  });

  for (const entry of entries) {
    const expectedTokenHash = tokenHashBySessionId.get(entry.sessionId);

    if (
      expectedTokenHash &&
      expectedTokenHash === hashToken(entry.token)
    ) {
      await removeAccountSession(entry.sessionId);
    }
  }

  revalidateSessionsPage(locale);

  return { success: true };
}

/**
 * accountUserId شناسه User است، نه شناسه Session.
 * این عملیات فقط حساب را از کوکی همین دستگاه حذف می‌کند و نشست‌های
 * آن حساب را روی دستگاه‌های دیگر لغو نمی‌کند.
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
      typeof entry.token === "string",
  );

  if (!entries.length) {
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

  if (!verifiedEntries.length) {
    throw new Error("ACCOUNT_SESSION_NOT_FOUND");
  }

  for (const entry of verifiedEntries) {
    await removeAccountSession(entry.sessionId);
  }

  revalidateSessionsPage(locale);

  return { success: true };
}
