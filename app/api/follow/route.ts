import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { readAccountSession } from "@/lib/session/guards/accountGuard";
import { createNotification } from "@/lib/notifications/service";

const MAX_ATTEMPTS = 3;

async function resolveViewer(accountId: unknown) {
  if (typeof accountId !== "string" || !accountId.trim()) {
    return {
      error: NextResponse.json(
        { error: "accountId is required" },
        { status: 400 }
      ),
    };
  }

  const auth = await readAccountSession(accountId);

  switch (auth.status) {
    case "AUTHENTICATED":
      return { userId: auth.session.userId };

    case "UNAUTHENTICATED":
    case "REAUTH_REQUIRED":
      return {
        error: NextResponse.json(
          { error: "Unauthorized" },
          { status: 401 }
        ),
      };

    case "ACCOUNT_MISMATCH":
      return {
        error: NextResponse.json(
          { error: "ACCOUNT_MISMATCH" },
          { status: 404 }
        ),
      };

    default:
      return {
        error: NextResponse.json(
          { error: auth.status },
          { status: 503 }
        ),
      };
  }
}

type FollowStatus = "PENDING" | "ACCEPTED";
type FollowNotificationType = "FOLLOW" | "FOLLOW_REQUEST" | null;

export async function POST(req: NextRequest) {
 const body = await req.json().catch(() => null);

const viewer = await resolveViewer(body?.accountId);

if ("error" in viewer) {
  return viewer.error;
}

const currentUserId = viewer.userId;

  const targetUserId = body?.targetUserId;

  if (typeof targetUserId !== "string" || !targetUserId.trim()) {
    return NextResponse.json({ error: "targetUserId is required" }, { status: 400 });
  }

  if (targetUserId === currentUserId) {
    return NextResponse.json({ error: "Cannot follow yourself" }, { status: 400 });
  }

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let followResult:
      | {
          status: FollowStatus;
          notificationType: FollowNotificationType;
        }
      | null;

    try {
      followResult = await prisma.$transaction(
        async (tx) => {
          const targetUser = await tx.user.findFirst({
            where: {
              id: targetUserId,
              deletedAt: null,
            },
            select: { isPrivate: true },
          });

          if (!targetUser) return null;

          const where = {
            followerId_followingId: {
              followerId: currentUserId,
              followingId: targetUserId,
            },
          };

          const existingFollow = await tx.follow.findUnique({
            where,
            select: { status: true },
          });

          // فالو پذیرفته‌شده با درخواست تکراری به PENDING برنمی‌گردد.
          const nextStatus: FollowStatus =
            existingFollow?.status === "ACCEPTED"
              ? "ACCEPTED"
              : targetUser.isPrivate
                ? "PENDING"
                : "ACCEPTED";

          const follow = await tx.follow.upsert({
            where,
            create: {
              followerId: currentUserId,
              followingId: targetUserId,
              status: nextStatus,
            },
            update: {
              status: nextStatus,
            },
            select: { status: true },
          });

          // فقط یکبار نوتیف بساز؛ و نوع نوتیف باید مطابق وضعیت باشد
          // - private => PENDING => FOLLOW_REQUEST
          // - public  => ACCEPTED => FOLLOW
          // درخواست/فالو تکراری => null
          const notificationType: FollowNotificationType =
            existingFollow
              ? null
              : follow.status === "PENDING"
                ? "FOLLOW_REQUEST"
                : "FOLLOW";

          return {
            status: follow.status as FollowStatus,
            notificationType,
          };
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        }
      );
    } catch (error) {
      const isRetryable =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2034" || error.code === "P2002");

      if (isRetryable && attempt < MAX_ATTEMPTS) continue;

      if (isRetryable) {
        return NextResponse.json({ error: "Follow conflict; please retry" }, { status: 409 });
      }

      console.error("Follow POST error:", error);
      return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }

    if (followResult === null) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (followResult.notificationType) {
      try {
        await createNotification({
          type: followResult.notificationType,
          recipientId: targetUserId,
          actorId: currentUserId,
        });
      } catch (notificationError) {
        console.error(
          `[${followResult.notificationType}] Notification creation failed:`,
          notificationError
        );
      }
    }

    return NextResponse.json({
      ok: true,
      status: followResult.status,
    });
  }

  return NextResponse.json({ error: "Follow conflict; please retry" }, { status: 409 });
}

export async function DELETE(req: NextRequest) {
 const body = await req.json().catch(() => null);

const viewer = await resolveViewer(body?.accountId);

if ("error" in viewer) {
  return viewer.error;
}

const currentUserId = viewer.userId;

  const targetUserId = body?.targetUserId;

  if (typeof targetUserId !== "string" || !targetUserId.trim()) {
    return NextResponse.json({ error: "targetUserId is required" }, { status: 400 });
  }

  await prisma.follow.deleteMany({
    where: {
      followerId: currentUserId,
      followingId: targetUserId,
    },
  });

  return NextResponse.json({ ok: true });
}
