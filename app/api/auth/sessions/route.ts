import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getSessionCookiePayload,
  getActiveSessionId,
  hashToken,
} from "@/lib/session";


export async function GET() {
  const payload = await getSessionCookiePayload();

  if (!payload?.accounts?.length) {
    return NextResponse.json({ sessions: [] });
  }

  const tokenHashes = payload.accounts.map((a) => hashToken(a.token));
  const now = new Date();

  const sessions = await prisma.session.findMany({
    where: {
      tokenHash: { in: tokenHashes },
      revokedAt: null,
      expiresAt: { gt: now },
      absoluteExpiresAt: { gt: now },
    },
    include: {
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

  const activeSessionId = await getActiveSessionId();

  const result = sessions
    .filter(
      (s) =>
        s.user.deletedAt === null &&
        s.tokenVersion === s.user.tokenVersion
    )
    .map((s) => ({
      id: s.id,
      username: s.user.username,
      fullName: s.user.fullName,
      avatarUrl: s.user.avatarUrl,
      isActive: s.id === activeSessionId,
    }));

  return NextResponse.json({ sessions: result });
}
