import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionCookiePayload, getActiveSessionId } from "@/lib/session";

export async function GET() {
  const payload = await getSessionCookiePayload();

  if (!payload?.accounts?.length) {
    return NextResponse.json({ sessions: [] });
  }

  const sessionIds = payload.accounts.map((a) => a.sessionId);

  const sessions = await prisma.session.findMany({
    where: {
      id: { in: sessionIds },
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          fullName: true,
          avatarUrl: true,
          deletedAt: true,
        },
      },
    },
  });

  const activeSessionId = await getActiveSessionId();

  const result = sessions
    .filter((s) => s.user.deletedAt === null)
    .map((s) => ({
      id: s.id,
      username: s.user.username,
      fullName: s.user.fullName,
      avatarUrl: s.user.avatarUrl,
      isActive: s.id === activeSessionId,
    }));

  return NextResponse.json({ sessions: result });
}
