// app/api/auth/signout/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  FamilyRevocationLockError,
  getSessionTokenForSlot,
  hashToken,
  listInstallationAccounts,
  logoutAllAccounts,
  logoutCurrentAccount,
  readActiveSession,
  resolveActiveSession,
  SessionInfrastructureError,
  switchAccount,
} from "@/lib/session";

const signoutSchema = z
  .object({
    userId: z.string().min(1).optional(),
    sessionId: z.string().min(1).optional(),
    logoutAll: z.boolean().optional(),
  })
  .refine(
    (data) =>
      !(data.logoutAll && (data.userId || data.sessionId)),
    {
      message:
        "Logout all cannot be combined with a specific account or session.",
    },
  );

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const parsed = signoutSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input." },
      { status: 400 },
    );
  }

  const { userId, sessionId, logoutAll } = parsed.data;

if (!logoutAll && !userId && !sessionId) {
  return NextResponse.json(
    { error: "A logout target is required." },
    { status: 400 },
  );
}

try {
  if (logoutAll === true) {
    await logoutAllAccounts();

    return NextResponse.json({
      success: true,
      switched: false,
      activeSessionId: null,
      deviceAccountId: null,
    });
  }

    const auth = await resolveActiveSession();

    if (auth.status === "INSTALLATION_CONFLICT") {
      return NextResponse.json(
        { error: "Installation conflict." },
        { status: 409 },
      );
    }

    if (auth.status === "ROTATION_IN_PROGRESS") {
      return NextResponse.json(
        { error: "Session is currently being updated. Try again." },
        {
          status: 503,
          headers: { "Retry-After": "1" },
        },
      );
    }

    if (auth.status !== "AUTHENTICATED") {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      );
    }

    const accounts = await listInstallationAccounts(
      auth.session.installationId,
    );

    const now = new Date();
    const candidates = await Promise.all(
      accounts.map(async (account) => {
        const token = await getSessionTokenForSlot(account.slot);

        if (!token) return null;

        const session = await prisma.session.findFirst({
          where: {
            tokenHash: hashToken(token),
            deviceAccountId: account.id,
            userId: account.userId,
            revokedAt: null,
            expiresAt: { gt: now },
            absoluteExpiresAt: { gt: now },
          },
          select: {
            id: true,
            userId: true,
            deviceAccountId: true,
            tokenVersion: true,
            user: {
              select: {
                tokenVersion: true,
                deletedAt: true,
              },
            },
          },
        });

        if (
          !session ||
          session.user.deletedAt !== null ||
          session.tokenVersion !== session.user.tokenVersion
        ) {
          return null;
        }

        return {
          account,
          session,
        };
      }),
    );

    const validCandidates = candidates.filter(
      (item): item is NonNullable<typeof item> => item !== null,
    );

    const target = validCandidates.find(({ account, session }) => {
      if (userId && account.userId !== userId) {
        return false;
      }

      if (sessionId && session.id !== sessionId) {
        return false;
      }

      return true;
    });

    // A supplied sessionId must identify a session belonging to
    // this Installation and backed by its current slot token.
    if (sessionId && !target) {
      return NextResponse.json(
        { error: "Session not found on this device." },
        { status: 403 },
      );
    }

    // Preserve idempotent behavior for a userId that is not
    // currently signed in on this Installation.
    // الف) وقتی userId داده شده ولی حساب روی دستگاه نیست
    if (!target) {
      return NextResponse.json({
        success: true,
        switched: true,
        activeSessionId: auth.session.id,
        deviceAccountId: auth.session.deviceAccountId,
      });
    }

    const targetIsActive = target.session.id === auth.session.id;

    if (!targetIsActive) {
      const switchedToTarget = await switchAccount(target.account.slot);

      if (!switchedToTarget) {
        return NextResponse.json(
          { error: "Target account session is no longer valid." },
          { status: 409 },
        );
      }
    }

   const loggedOut = await logoutCurrentAccount();

if (!loggedOut) {
  return NextResponse.json(
    { error: "Unable to sign out from this account." },
    { status: 409 },
  );
}

// اگر اکانت فعال خارج شده، اکانت معتبر دیگری را فعال کن.
if (targetIsActive) {
  const fallback = validCandidates.find(
    ({ session }) => session.id !== target.session.id,
  );

  // اکانت دیگری با سشن معتبر وجود ندارد.
  if (!fallback) {
    return NextResponse.json({
      success: true,
      switched: false,
      activeSessionId: null,
      deviceAccountId: null,
    });
  }

  const activated = await switchAccount(fallback.account.slot);

  if (!activated) {
    return NextResponse.json({
      success: true,
      switched: false,
      activeSessionId: null,
      deviceAccountId: null,
    });
  }

  // فعال شدن اکانت جایگزین را دوباره از روی کوکی اعتبارسنجی کن.
  const nextAuth = await readActiveSession();

  if (
    nextAuth.status !== "AUTHENTICATED" ||
    nextAuth.session.deviceAccountId !== fallback.account.id
  ) {
    return NextResponse.json(
      { error: "Unable to activate the remaining account." },
      { status: 503 },
    );
  }

  return NextResponse.json({
    success: true,
    switched: true,
    activeSessionId: nextAuth.session.id,
    deviceAccountId: nextAuth.session.deviceAccountId,
  });
}

    // Restore the account that was active before this operation.
    const restored = await switchAccount(auth.session.slot);

    // ب) وقتی بازیابی حساب قبلی ناموفق است
    if (!restored) {
      return NextResponse.json(
        {
          success: true,
          switched: false,
          activeSessionId: null,
          deviceAccountId: null,
        },
        { status: 200 },
      );
    }

    // ج) پاسخ موفق نهایی پس از خروج از حساب غیرفعال و بازگشت به حساب فعال
    return NextResponse.json({
      success: true,
      switched: true,
      activeSessionId: auth.session.id,
      deviceAccountId: auth.session.deviceAccountId,
    });
  } catch (error) {
    if (
      error instanceof FamilyRevocationLockError ||
      error instanceof SessionInfrastructureError
    ) {
      console.error("Signout infrastructure error:", error);

      return NextResponse.json(
        { error: "Sign out is temporarily unavailable." },
        {
          status: 503,
          headers: { "Retry-After": "2" },
        },
      );
    }

    console.error("Signout error:", error);

    return NextResponse.json(
      { error: "Failed to sign out." },
      { status: 500 },
    );
  }
}
