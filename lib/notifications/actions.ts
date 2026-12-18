"use server";

import { FollowStatus, NotificationType, Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getCurrentUserById } from "@/lib/session";
import { readAccountSession } from "@/lib/session/guards/accountGuard";
export type NotificationFilter = "ALL" | "VERIFIED" | "MENTIONS";

const MAX_NOTIFICATION_LIMIT = 100;

async function requireNotificationUser(accountId: string) {
  const auth = await readAccountSession(accountId);

  switch (auth.status) {
    case "AUTHENTICATED": {
      const user = await getCurrentUserById(auth.session.userId);

      if (!user || user.deletedAt) {
        throw new Error("Unauthorized");
      }

      return user;
    }

    case "UNAUTHENTICATED":
    case "REAUTH_REQUIRED":
      throw new Error("Unauthorized");

    case "ACCOUNT_MISMATCH":
      throw new Error("Account mismatch");

    case "ROTATION_IN_PROGRESS":
    case "INSTALLATION_CONFLICT":
      throw new Error("Session temporarily unavailable");

    case "TEMPORARY_ERROR":
      throw new Error("Temporary session error");
  }
}

const notificationInclude = {
  actor: {
    select: {
      id: true,
      username: true,
      fullName: true,
      avatarUrl: true,
      badge: true,
      isPrivate: true,
    },
  },
  post: {
    select: {
      id: true,
      content: true,
    },
  },
  message: {
    select: {
      id: true,
      content: true,
      conversationId: true,
    },
  },
} satisfies Prisma.NotificationInclude;

type NotificationWithRelations = Prisma.NotificationGetPayload<{
  include: typeof notificationInclude;
}>;

function getSafeLimit(limit: number): number {
  if (!Number.isFinite(limit)) return 20;
  return Math.max(1, Math.min(Math.floor(limit), MAX_NOTIFICATION_LIMIT));
}

function isVerifiedBadge(badge: unknown): boolean {
  if (typeof badge === "string") {
    const value = badge.trim().toUpperCase();

    return (
      value.length > 0 &&
      !["NONE", "NO_BADGE", "UNVERIFIED", "NOT_VERIFIED"].includes(value)
    );
  }

  return Boolean(badge);
}

/**
 * شرط پایهٔ واکشی اعلان‌ها، همراه با فیلترهای بلاک، میوت و soft delete.
 */
function buildNotificationWhere(
  recipientId: string,
  filter: NotificationFilter,
  unreadOnly = false,
): Prisma.NotificationWhereInput {
  return {
    recipientId,
    deletedAt: null,
    ...(unreadOnly ? { isRead: false } : {}),
    ...(filter === "MENTIONS"
      ? { type: NotificationType.MENTION }
      : { type: { not: NotificationType.MESSAGE } }),
    actor: {
      isNot: {
        OR: [
          { blockedBy: { some: { blockerId: recipientId } } },
          { blocking: { some: { blockedId: recipientId } } },
          { mutedBy: { some: { muterId: recipientId } } },
        ],
      },
    },
  };
}

/**
 * اعلان تعامل محتواییِ کاربر پرایوت فقط وقتی نمایش داده می‌شود
 * که گیرنده، فالوئر تأییدشدهٔ او باشد.
 */
async function filterValidNotifications(
  recipientId: string,
  notifications: NotificationWithRelations[],
): Promise<NotificationWithRelations[]> {
  const validNotifications: NotificationWithRelations[] = [];

  const privateContentTypes: NotificationType[] = [
    NotificationType.LIKE,
    NotificationType.REPOST,
    NotificationType.QUOTE,
    NotificationType.REPLY,
    NotificationType.MENTION,
  ];

  for (const notification of notifications) {
    if (
      !notification.actor ||
      !privateContentTypes.includes(notification.type)
    ) {
      validNotifications.push(notification);
      continue;
    }

    if (notification.actor.isPrivate) {
      const follow = await prisma.follow.findUnique({
        where: {
          followerId_followingId: {
            followerId: recipientId,
            followingId: notification.actor.id,
          },
        },
        select: { status: true },
      });

      if (!follow || follow.status !== FollowStatus.ACCEPTED) {
        continue;
      }
    }

    validNotifications.push(notification);
  }

  return validNotifications;
}

export async function getNotifications(
  accountId: string,
  {
    cursor,
    limit = 20,
    filter = "ALL",
  }: {
    cursor?: string;
    limit?: number;
    filter?: NotificationFilter;
  },
) {
  const user = await requireNotificationUser(accountId);
  if (!user) throw new Error("Unauthorized");

  const safeLimit = getSafeLimit(limit);
  const where = buildNotificationWhere(user.id, filter);

  const scanLimit =
    filter === "VERIFIED" ? Math.max(safeLimit + 1, 50) : safeLimit + 1;

  const collected: NotificationWithRelations[] = [];
  let scanCursor = cursor;

  while (collected.length <= safeLimit) {
    const batch = await prisma.notification.findMany({
      where,
      take: scanLimit,
      ...(scanCursor ? { cursor: { id: scanCursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: notificationInclude,
    });

    if (batch.length === 0) break;

    const validatedBatch = await filterValidNotifications(user.id, batch);

    for (const notification of validatedBatch) {
      if (
        filter !== "VERIFIED" ||
        isVerifiedBadge(notification.actor?.badge)
      ) {
        collected.push(notification);
      }
    }

    if (batch.length < scanLimit) break;

    scanCursor = batch[batch.length - 1].id;
  }

  const hasMore = collected.length > safeLimit;
  const page = hasMore ? collected.slice(0, safeLimit) : collected;

  return {
    notifications: page,
    nextCursor: hasMore ? page[page.length - 1]?.id : undefined,
  };
}

export async function getUnreadNotificationsCount(
  accountId: string,
) {
  const user = await requireNotificationUser(accountId);

  return prisma.notification.count({
    where: buildNotificationWhere(user.id, "ALL", true),
  });
}

export async function markAllNotificationsAsRead(
  accountId: string,
  filter: NotificationFilter = "ALL",
) {
  const user = await requireNotificationUser(accountId);
  if (!user) throw new Error("Unauthorized");

  const where = buildNotificationWhere(user.id, filter, true);

  const unreadNotifications = await prisma.notification.findMany({
    where,
    include: notificationInclude,
  });

  const validatedUnread = await filterValidNotifications(
    user.id,
    unreadNotifications,
  );

  const targetIds = validatedUnread
    .filter(
      (notification) =>
        filter !== "VERIFIED" ||
        isVerifiedBadge(notification.actor?.badge),
    )
    .map((notification) => notification.id);

  if (targetIds.length > 0) {
    await prisma.notification.updateMany({
      where: {
        recipientId: user.id,
        deletedAt: null,
        isRead: false,
        id: { in: targetIds },
      },
      data: { isRead: true },
    });
  }

  revalidatePath("/[locale]/notifications", "page");
  revalidatePath("/[locale]", "layout");

  return { success: true };
}

export async function markNotificationAsRead(
  accountId: string,
  notificationId: string,
) {
  const user = await requireNotificationUser(accountId);
  if (!user) throw new Error("Unauthorized");

  await prisma.notification.updateMany({
    where: {
      id: notificationId,
      recipientId: user.id,
      deletedAt: null,
    },
    data: { isRead: true },
  });

 revalidatePath("/[locale]/a/[accountId]/notifications", "page");
revalidatePath("/[locale]", "layout");

  return { success: true };
}
