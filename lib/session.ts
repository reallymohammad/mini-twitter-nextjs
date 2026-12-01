
import { cookies, headers } from "next/headers";
import { createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { AuthEventType, Prisma } from "@prisma/client";
import { getGeoDetailsFromIp } from "@/lib/geoip";
import { parseDeviceDetails } from "@/lib/device";
import {
  computeDeviceFingerprint,
  processLoginSecurity,
} from "@/lib/auth/security";

// تغییر نام به __Host-session فقط با برنامهٔ انتقال انجام شود؛ وگرنه همهٔ کاربران خارج می‌شوند.
const COOKIE_NAME = "session";

const DAY_MS = 86_400_000;
const SLIDING_EXPIRATION_DAYS = 7;
const ABSOLUTE_EXPIRATION_DAYS = 30;
const SHORT_SESSION_DAYS = 1;
const LAST_SEEN_UPDATE_MS = 15 * 60 * 1000;
const ROTATION_MIN_INTERVAL_MS = 6 * 60 * 60 * 1000;
const RACE_WINDOW_MS = 10 * 1000;
const RETENTION_MARGIN_MS = DAY_MS;

export type SessionAccountEntry = {
  sessionId: string;
  token: string;
  userId: string;
};

export type SessionCookiePayload = {
  accounts: SessionAccountEntry[];
  activeSessionId: string;
};

type SessionWithUser = Prisma.SessionGetPayload<{
  include: { user: true };
}>;

// ==========================================
// HELPERS & CRYPTO
// ==========================================

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function generateSecureToken(): string {
  return randomBytes(32).toString("hex");
}

function getCookieOptions(maxAgeSeconds: number) {
  const isProduction = process.env.NODE_ENV === "production";

  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

function maxAgeFor(days: number) {
  return days * 86400;
}

async function getClientContext() {
  const headersList = await headers();
  const ua = headersList.get("user-agent") ?? undefined;

  const trustedIpHeader = process.env.TRUSTED_CLIENT_IP_HEADER;

  const ip =
    (trustedIpHeader
      ? headersList.get(trustedIpHeader)?.split(",")[0]?.trim()
      : undefined) ||
    headersList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headersList.get("x-real-ip")?.trim() ||
    undefined;

  const uaHash = ua
    ? createHash("sha256").update(ua).digest("hex")
    : undefined;

  const deviceDetails = parseDeviceDetails(ua);
  const deviceId = computeDeviceFingerprint(ua, deviceDetails);

  return { ip, ua, uaHash, deviceDetails, deviceId };
}

function isValidEntry(value: unknown): value is SessionAccountEntry {
  if (!value || typeof value !== "object") return false;

  const v = value as Record<string, unknown>;

  return (
    typeof v.sessionId === "string" &&
    typeof v.token === "string" &&
    typeof v.userId === "string"
  );
}

async function logAuthEvent(
  data: Prisma.AuthEventUncheckedCreateInput,
) {
  await prisma.authEvent.create({ data }).catch(() => null);
}

function isSessionUsable(session: SessionWithUser, now: Date) {
  return (
    !session.revokedAt &&
    session.expiresAt > now &&
    session.absoluteExpiresAt > now &&
    session.tokenVersion === session.user.tokenVersion &&
    !session.user.deletedAt
  );
}

// ==========================================
// COOKIE MANAGEMENT
// ==========================================

export async function getSessionCookiePayload(): Promise<SessionCookiePayload | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(COOKIE_NAME)?.value;

  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as unknown;

    if (
      parsed &&
      typeof parsed === "object" &&
      Array.isArray((parsed as Record<string, unknown>).accounts) &&
      typeof (parsed as Record<string, unknown>).activeSessionId === "string"
    ) {
      const p = parsed as SessionCookiePayload;
      const accounts = p.accounts.filter(isValidEntry);

      if (accounts.length === 0) return null;

      return {
        accounts,
        activeSessionId: p.activeSessionId,
      };
    }

    return null;
  } catch {
    return null;
  }
}

async function saveSessionCookiePayload(
  payload: SessionCookiePayload,
  maxAgeSeconds = maxAgeFor(ABSOLUTE_EXPIRATION_DAYS),
) {
  const cookieStore = await cookies();

  cookieStore.set(
    COOKIE_NAME,
    JSON.stringify(payload),
    getCookieOptions(maxAgeSeconds),
  );
}

/**
 * حذف یک ورودی Session از کوکی چندحسابی همین دستگاه.
 *
 * این تابع فقط کوکی را تغییر می‌دهد و Session دیتابیس را revoke نمی‌کند.
 */
async function removeSessionEntryFromCookie(
  sessionId: string,
): Promise<void> {
  const payload = await getSessionCookiePayload();

  if (!payload) {
    return;
  }

  const remaining = payload.accounts.filter(
    (entry) => entry.sessionId !== sessionId,
  );

  // چنین sessionIdای اصلاً در کوکی وجود نداشت.
  if (remaining.length === payload.accounts.length) {
    return;
  }

  if (remaining.length === 0) {
    const cookieStore = await cookies();
    cookieStore.delete(COOKIE_NAME);
    return;
  }

  const activeSessionId =
    payload.activeSessionId === sessionId
      ? remaining[0].sessionId
      : payload.activeSessionId;

  await saveSessionCookiePayload({
    accounts: remaining,
    activeSessionId,
  });
}

/**
 * فقط ورودی نشست را از کوکی چندحسابی همین دستگاه حذف می‌کند.
 *
 * این تابع Session را در دیتابیس revoke نمی‌کند و AuthEvent نمی‌سازد.
 * فقط زمانی استفاده شود که Session قبلاً با منطق دیگری revoke شده است.
 */
export async function removeAccountSessionFromCookie(
  sessionId: string,
): Promise<void> {
  await removeSessionEntryFromCookie(sessionId);
}

// ==========================================
// SESSION OPERATIONS
// ==========================================

/**
 * ایجاد سشن جدید در دیتابیس
 */
export async function createSession(
  userId: string,
  remember = true,
) {
  const now = new Date();
  const { ip, ua, uaHash, deviceDetails, deviceId } =
    await getClientContext();

  const geo = await getGeoDetailsFromIp(ip);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { tokenVersion: true },
  });

  if (!user) {
    throw new Error("User not found");
  }

  const token = generateSecureToken();
  const tokenHash = hashToken(token);

  const slidingDays = remember
    ? SLIDING_EXPIRATION_DAYS
    : SHORT_SESSION_DAYS;

  const absoluteDays = remember
    ? ABSOLUTE_EXPIRATION_DAYS
    : SHORT_SESSION_DAYS;

  const session = await prisma.session.create({
    data: {
      userId,
      tokenHash,
      familyId: randomBytes(16).toString("hex"),
      tokenVersion: user.tokenVersion,
      uaHash,
      deviceLabel: deviceDetails.deviceLabel,
      deviceId,
      country: geo.countryCode,
      device: deviceDetails.deviceLabel,
      ip,
      lastSeenAt: now,
      rotatedAt: now,
      expiresAt: new Date(now.getTime() + slidingDays * DAY_MS),
      absoluteExpiresAt: new Date(now.getTime() + absoluteDays * DAY_MS),
    },
  });

  await logAuthEvent({
    type: AuthEventType.LOGIN_SUCCESS,
    userId,
    sessionId: session.id,
    ip,
    country: geo.countryCode,
    uaHash,
    deviceId,
    meta: {
      location: geo.location,
      device: deviceDetails.deviceLabel,
    },
  });

  await prisma.sessionHistory
    .create({
      data: {
        userId,
        sessionId: session.id,
        ip: ip ?? "Unknown",
        location: geo.location,
        device: deviceDetails.deviceLabel,
        country: geo.country,
        city: geo.city,
        browser: deviceDetails.browser,
        os: deviceDetails.os,
      },
    })
    .catch((error) => {
      console.error("Failed to create session history:", error);
      return null;
    });

  // اجرای بررسی امنیتی دستگاه/کشور جدید بدون مسدود کردن ورود در صورت خطا
  await processLoginSecurity({
    userId,
    sessionId: session.id,
    ip,
    ua,
    uaHash,
    deviceId,
    deviceDetails,
    geo,
  }).catch((error: unknown) => {
    console.error("Failed to process login security:", error);
    return null;
  });

  return { session, token };
}

/**
 * ست کردن کوکی اولیه ورود
 */
export async function setSessionCookie(
  sessionId: string,
  token: string,
  userId: string,
  remember = true,
) {
  const maxAge = maxAgeFor(
    remember ? ABSOLUTE_EXPIRATION_DAYS : SHORT_SESSION_DAYS,
  );

  await saveSessionCookiePayload(
    {
      accounts: [{ sessionId, token, userId }],
      activeSessionId: sessionId,
    },
    maxAge,
  );
}

/**
 * اضافه کردن سشن جدید به لیست اکانت‌های لاگین‌شده
 */
export async function addAccountSession(
  sessionId: string,
  token: string,
  userId: string,
  remember = true,
) {
  const current = await getSessionCookiePayload();

  const accounts = current
    ? current.accounts.filter((a) => a.userId !== userId)
    : [];

  accounts.push({ sessionId, token, userId });

  const maxAge = maxAgeFor(
    remember ? ABSOLUTE_EXPIRATION_DAYS : SHORT_SESSION_DAYS,
  );

  await saveSessionCookiePayload(
    {
      accounts,
      activeSessionId: sessionId,
    },
    maxAge,
  );
}

export async function getActiveSessionId(): Promise<string | null> {
  const payload = await getSessionCookiePayload();
  return payload?.activeSessionId ?? null;
}

/**
 * لغو کل family در صورت کشف Replay Attack
 */
async function revokeFamily(
  familyId: string,
  userId: string,
) {
  await prisma.session.updateMany({
    where: {
      familyId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
      revokedReason: "TOKEN_REUSE_DETECTED",
    },
  });

  await logAuthEvent({
    type: AuthEventType.TOKEN_REUSE_DETECTED,
    userId,
    meta: { reason: "token_reuse" },
  });
}

async function handleUnknownToken(
  tokenHash: string,
  now: Date,
) {
  const consumed = await prisma.consumedToken.findUnique({
    where: { tokenHash },
  });

  if (!consumed) return;

  // اگر درخواست هم‌زمان در پنجره ۱۰ ثانیه‌ای مجاز باشد، family لغو نمی‌شود
  if (now.getTime() - consumed.consumedAt.getTime() <= RACE_WINDOW_MS) {
    return;
  }

  await revokeFamily(consumed.familyId, consumed.userId);
}

/**
 * دریافت سشن فعال جاری و اعتبارسنجی امنیتی
 */
export async function getActiveSession(): Promise<SessionWithUser | null> {
  const payload = await getSessionCookiePayload();

  if (!payload) return null;

  const activeEntry = payload.accounts.find(
    (a) => a.sessionId === payload.activeSessionId,
  );

  if (!activeEntry) return null;

  const tokenHash = hashToken(activeEntry.token);
  const now = new Date();

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!session) {
    await handleUnknownToken(tokenHash, now);
    return null;
  }

  if (!isSessionUsable(session, now)) return null;

  // تمدید لغزان lastSeenAt هر ۱۵ دقیقه
  if (
    now.getTime() - session.lastSeenAt.getTime() >
    LAST_SEEN_UPDATE_MS
  ) {
    const newExpiresAt = new Date(
      Math.min(
        now.getTime() + SLIDING_EXPIRATION_DAYS * DAY_MS,
        session.absoluteExpiresAt.getTime(),
      ),
    );

    await prisma.session
      .update({
        where: { id: session.id },
        data: {
          lastSeenAt: now,
          expiresAt: newExpiresAt,
        },
      })
      .catch(() => null);
  }

  return session;
}

/**
 * چرخش توکن سشن فعال با تراکنش شرطی و ضد race-condition
 */
export async function rotateActiveSessionIfDue(): Promise<boolean> {
  const payload = await getSessionCookiePayload();

  if (!payload) return false;

  const entry = payload.accounts.find(
    (a) => a.sessionId === payload.activeSessionId,
  );

  if (!entry) return false;

  const now = new Date();
  const oldHash = hashToken(entry.token);

  const session = await prisma.session.findUnique({
    where: { tokenHash: oldHash },
    include: { user: true },
  });

  if (!session || !isSessionUsable(session, now)) return false;

  if (
    now.getTime() - session.rotatedAt.getTime() <
    ROTATION_MIN_INTERVAL_MS
  ) {
    return false;
  }

  const newToken = generateSecureToken();
  const newHash = hashToken(newToken);

  const rotated = await prisma.$transaction(async (tx) => {
    const res = await tx.session.updateMany({
      where: {
        id: session.id,
        tokenHash: oldHash,
        revokedAt: null,
      },
      data: {
        tokenHash: newHash,
        rotatedAt: now,
      },
    });

    if (res.count !== 1) return false;

    await tx.consumedToken.create({
      data: {
        tokenHash: oldHash,
        sessionId: session.id,
        userId: session.userId,
        familyId: session.familyId,
        consumedAt: now,
        expiresAt: new Date(
          session.absoluteExpiresAt.getTime() + RETENTION_MARGIN_MS,
        ),
      },
    });

    return true;
  });

  if (!rotated) return false;

  const accounts = payload.accounts.map((a) =>
    a.sessionId === session.id
      ? { ...a, token: newToken }
      : a,
  );

  const remainingSeconds = Math.max(
    1,
    Math.floor(
      (session.absoluteExpiresAt.getTime() - now.getTime()) / 1000,
    ),
  );

  await saveSessionCookiePayload(
    {
      accounts,
      activeSessionId: payload.activeSessionId,
    },
    remainingSeconds,
  );

  return true;
}

/**
 * دریافت کاربر فعال
 */
export async function getCurrentUser() {
  const session = await getActiveSession();
  return session?.user ?? null;
}

/**
 * تعویض نشست فعال بین حساب‌ها
 */
export async function switchAccount(sessionId: string) {
  const payload = await getSessionCookiePayload();

  if (!payload) {
    throw new Error("No active sessions found");
  }

  const account = payload.accounts.find(
    (a) => a.sessionId === sessionId,
  );

  if (!account) {
    throw new Error("Session not found in current device sessions");
  }

  const now = new Date();

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(account.token) },
    include: { user: true },
  });

  if (!session || !isSessionUsable(session, now)) {
    const updatedAccounts = payload.accounts.filter(
      (a) => a.sessionId !== sessionId,
    );

    if (updatedAccounts.length === 0) {
      const cookieStore = await cookies();
      cookieStore.delete(COOKIE_NAME);
    } else {
      await saveSessionCookiePayload({
        accounts: updatedAccounts,
        activeSessionId:
          payload.activeSessionId === sessionId
            ? updatedAccounts[0].sessionId
            : payload.activeSessionId,
      });
    }

    throw new Error("Session expired or revoked");
  }

  await saveSessionCookiePayload({
    accounts: payload.accounts,
    activeSessionId: sessionId,
  });

  return session;
}

/**
 * خروج واقعی از یک حساب مشخص روی همین دستگاه.
 *
 * نشست متناظر در دیتابیس revoke می‌شود، رویداد LOGOUT ثبت می‌شود
 * و ورودی آن از کوکی چندحسابی حذف می‌گردد.
 */
export async function removeAccountSession(
  sessionId: string,
): Promise<void> {
  const payload = await getSessionCookiePayload();

  if (!payload) {
    return;
  }

  const targetAccount = payload.accounts.find(
    (entry) => entry.sessionId === sessionId,
  );

  if (targetAccount) {
    const tokenHash = hashToken(targetAccount.token);

    const row = await prisma.session
      .findFirst({
        where: {
          id: sessionId,
          userId: targetAccount.userId,
          tokenHash,
        },
        select: {
          id: true,
          userId: true,
        },
      })
      .catch(() => null);

    if (row) {
      const revokedAt = new Date();

      // فقط نشست فعالی که هنوز revoke نشده است تغییر می‌کند.
      const result = await prisma.session
        .updateMany({
          where: {
            id: row.id,
            userId: row.userId,
            tokenHash,
            revokedAt: null,
          },
          data: {
            revokedAt,
            revokedReason: "USER_LOGOUT",
          },
        })
        .catch(() => ({ count: 0 }));

      // فقط اگر همین فراخوانی نشست را revoke کرد، LOGOUT ثبت می‌شود.
      if (result.count === 1) {
        await logAuthEvent({
          type: AuthEventType.LOGOUT,
          userId: row.userId,
          sessionId: row.id,
        });
      }
    }
  }

  // حتی اگر نشست منقضی، حذف یا قبلاً revoke شده باشد،
  // ورودی خراب/قدیمی آن باید از کوکی پاک شود.
  await removeSessionEntryFromCookie(sessionId);
}

/**
 * خروج کامل از تمامی اکانت‌ها
 */
export async function clearAllSessions() {
  const payload = await getSessionCookiePayload();

  if (payload && payload.accounts.length > 0) {
    const hashes = payload.accounts.map((a) => hashToken(a.token));

    const rows = await prisma.session
      .findMany({
        where: {
          tokenHash: { in: hashes },
          revokedAt: null,
        },
        select: {
          id: true,
          userId: true,
        },
      })
      .catch(() => []);

    if (rows.length > 0) {
      await prisma.session
        .updateMany({
          where: {
            id: { in: rows.map((r) => r.id) },
          },
          data: {
            revokedAt: new Date(),
            revokedReason: "LOGOUT_ALL",
          },
        })
        .catch(() => null);

      await prisma.authEvent
        .createMany({
          data: rows.map((r) => ({
            type: AuthEventType.LOGOUT,
            userId: r.userId,
            sessionId: r.id,
          })),
        })
        .catch(() => null);
    }
  }

  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}
