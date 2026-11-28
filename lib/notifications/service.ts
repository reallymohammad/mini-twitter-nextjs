import {
  FollowStatus,
  NotificationFilterLevel,
  NotificationType,
} from "@prisma/client";

import { prisma } from "@/lib/prisma";

interface CreateNotificationParams {
  type: NotificationType;
  recipientId: string;
  actorId: string;
  postId?: string | null;
  messageId?: string | null;
  reportId?: string | null;
}

const PRIVATE_INTERACTION_TYPES: ReadonlySet<NotificationType> = new Set([
  NotificationType.LIKE,
  NotificationType.REPOST,
  NotificationType.QUOTE,
  NotificationType.REPLY,
  NotificationType.MENTION,
]);

export function isVerifiedBadge(badge: unknown): boolean {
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
 * بررسی اینکه آیا بر اساس سطح فیلتر کاربر گیرنده، اعلان باید ساخته شود یا خیر.
 */
async function canSendByFilterLevel({
  level,
  recipientId,
  actorId,
  actorBadge,
}: {
  level: NotificationFilterLevel;
  recipientId: string;
  actorId: string;
  actorBadge: unknown;
}): Promise<boolean> {
  if (level === "NONE") return false;
  if (level === "EVERYONE") return true;

  if (level === "VERIFIED") {
    return isVerifiedBadge(actorBadge);
  }

  if (level === "FOLLOWING") {
    // گیرنده باید actor را فالو داشته باشد
    const follow = await prisma.follow.findUnique({
      where: {
        followerId_followingId: {
          followerId: recipientId,
          followingId: actorId,
        },
      },
      select: { status: true },
    });

    return follow?.status === FollowStatus.ACCEPTED;
  }

  return true;
}

export async function createNotification({
  type,
  recipientId,
  actorId,
  postId,
  messageId,
  reportId,
}: CreateNotificationParams) {
  if (!recipientId || !actorId || recipientId === actorId) {
    return null;
  }

  try {
    // ۱. بررسی بلاک دوطرفه
    const block = await prisma.block.findFirst({
      where: {
        OR: [
          { blockerId: recipientId, blockedId: actorId },
          { blockerId: actorId, blockedId: recipientId },
        ],
      },
      select: { blockerId: true },
    });

    if (block) return null;

    // ۲. میوت شدن actor توسط گیرنده
    const isMuted = await prisma.mute.findUnique({
      where: {
        muterId_mutedId: {
          muterId: recipientId,
          mutedId: actorId,
        },
      },
      select: { muterId: true },
    });

    if (isMuted) return null;

    // ۳. واکشی اطلاعات مورد نیاز actor (پرایوت بودن و نشان تأیید برای فیلترها)
    const actor = await prisma.user.findUnique({
      where: { id: actorId },
      select: { isPrivate: true, badge: true },
    });

    if (!actor) return null;

    // ۴. بررسی پرایوت بودن برای محتواهای تعاملی
    if (actor.isPrivate && PRIVATE_INTERACTION_TYPES.has(type)) {
      const follow = await prisma.follow.findUnique({
        where: {
          followerId_followingId: {
            followerId: recipientId,
            followingId: actorId,
          },
        },
        select: { status: true },
      });

      if (!follow || follow.status !== FollowStatus.ACCEPTED) {
        return null;
      }
    }

    // ۵. بررسی فیلترهای جدید تنطیمات گیرنده بر اساس NotificationFilterLevel
    const settings = await prisma.userSettings.findUnique({
      where: { userId: recipientId },
    });

    if (settings) {
      let activeFilter: NotificationFilterLevel = "EVERYONE";

      switch (type) {
        case NotificationType.LIKE:
          activeFilter = settings.notifyLikesFilter;
          break;
        case NotificationType.REPLY:
          activeFilter = settings.notifyRepliesFilter;
          break;
        case NotificationType.FOLLOW:
        case NotificationType.FOLLOW_REQUEST:
        case NotificationType.FOLLOW_ACCEPT:
          activeFilter = settings.notifyFollowsFilter;
          break;
        case NotificationType.MENTION:
          activeFilter = settings.notifyMentionsFilter;
          break;
        case NotificationType.MESSAGE:
          activeFilter = settings.notifyMessagesFilter;
          break;
        case NotificationType.REPOST:
          activeFilter = settings.notifyRepostsFilter;
          break;
        case NotificationType.QUOTE:
          activeFilter = settings.notifyQuotesFilter;
          break;
        default:
          activeFilter = "EVERYONE";
      }

      const isAllowed = await canSendByFilterLevel({
        level: activeFilter,
        recipientId,
        actorId,
        actorBadge: actor.badge,
      });

      if (!isAllowed) {
        return null;
      }
    }

    // ۶. LIKE و REPOST: اگر اعلان قبلی وجود دارد، همان را احیا کن یا نگه دار
    if (
      postId &&
      (type === NotificationType.LIKE ||
        type === NotificationType.REPOST)
    ) {
      const existing = await prisma.notification.findFirst({
        where: {
          recipientId,
          actorId,
          postId,
          type,
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });

      if (existing) {
        if (existing.deletedAt !== null) {
          return await prisma.notification.update({
            where: { id: existing.id },
            data: {
              deletedAt: null,
            },
          });
        }

        return existing;
      }
    }

    // ۷. ساخت رکورد اعلان جدید
    return await prisma.notification.create({
      data: {
        type,
        recipientId,
        actorId,
        ...(postId ? { postId } : {}),
        ...(messageId ? { messageId } : {}),
        ...(reportId ? { reportId } : {}),
      },
    });
  } catch (error) {
    console.error(
      `[createNotification] Failed to create ${type} notification`,
      {
        recipientId,
        actorId,
        postId,
        messageId,
        reportId,
        error,
      },
    );

    return null;
  }
}
