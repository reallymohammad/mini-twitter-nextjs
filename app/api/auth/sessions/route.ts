// app/api/auth/sessions/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  FamilyRevocationLockError,
  getSessionTokenForSlot,
  hashToken,
  listInstallationAccounts,
  resolveActiveSession,
  SessionInfrastructureError,
} from "@/lib/session";

export const dynamic = "force-dynamic";

function sessionsResponse(
  body: unknown,
  status = 200,
  headers?: HeadersInit,
) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Cache-Control", "private, no-store, no-cache, max-age=0");

  return NextResponse.json(body, {
    status,
    headers: responseHeaders,
  });
}

export async function GET() {
  try {
    const auth = await resolveActiveSession();

    if (auth.status === "INSTALLATION_CONFLICT") {
      return sessionsResponse(
        { sessions: [], error: "Installation conflict." },
        409,
      );
    }

    if (auth.status === "ROTATION_IN_PROGRESS") {
      return sessionsResponse(
        { sessions: [], error: "Session update in progress." },
        503,
        { "Retry-After": "1" },
      );
    }

    if (auth.status !== "AUTHENTICATED") {
      return sessionsResponse(
        { sessions: [] },
        401,
      );
    }

    const accounts = await listInstallationAccounts(
      auth.session.installationId,
    );

    const now = new Date();

    const credentials = await Promise.all(
      accounts.map(async (account) => {
        const token = await getSessionTokenForSlot(account.slot);

        if (!token) return null;

        return {
          account,
          tokenHash: hashToken(token),
        };
      }),
    );

    const validCredentials = credentials.filter(
      (
        item,
      ): item is NonNullable<typeof item> => item !== null,
    );

    if (validCredentials.length === 0) {
      return sessionsResponse({ sessions: [] });
    }

    const sessions = await prisma.session.findMany({
      where: {
        OR: validCredentials.map(({ account, tokenHash }) => ({
          tokenHash,
          deviceAccountId: account.id,
          userId: account.userId,
        })),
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
            id: true,
            username: true,
            fullName: true,
            avatarUrl: true,
            deletedAt: true,
            tokenVersion: true,
          },
        },
      },
    });

    const accountById = new Map(
      validCredentials.map(({ account }) => [
        account.id,
        account,
      ]),
    );

    const result = sessions
      .filter((session) => {
        const account = session.deviceAccountId
          ? accountById.get(session.deviceAccountId)
          : null;

        return (
          account !== undefined &&
          account !== null &&
          session.userId === account.userId &&
          session.user.deletedAt === null &&
          session.tokenVersion === session.user.tokenVersion
        );
      })
      .map((session) => {
        const account = accountById.get(
          session.deviceAccountId!,
        )!;

        return {
          id: session.id,
          userId: session.user.id,
          username: session.user.username,
          fullName: session.user.fullName,
          avatarUrl: session.user.avatarUrl,
          slot: account.slot,
          isActive: session.id === auth.session.id,
        };
      });

    return sessionsResponse({ sessions: result });
  } catch (error) {
    if (
      error instanceof FamilyRevocationLockError ||
      error instanceof SessionInfrastructureError
    ) {
      console.error("Auth/sessions infrastructure error:", error);

      return sessionsResponse(
        { sessions: [], error: "Sessions are temporarily unavailable." },
        503,
        { "Retry-After": "2" },
      );
    }

    console.error("Auth/sessions failed:", error);

    return sessionsResponse(
      { sessions: [], error: "Failed to load sessions." },
      500,
    );
  }
}
