import "server-only";

import { NotificationFilterLevel, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { getCurrentUserById } from "@/lib/session";
import { readAccountSession } from "@/lib/session/guards/accountGuard";

async function getCurrentUserId() {
  const user = await getCurrentUser();

  if (!user || user.deletedAt) {
    return null;
  }

  return user.id;
}

function getUnreadCutoff(
  lastReadAt: Date | null,
  deletedAt: Date | null,
): Date | null {
  if (!lastReadAt) return deletedAt;
  if (!deletedAt) return lastReadAt;

  return lastReadAt > deletedAt ? lastReadAt : deletedAt;
}

type UnreadMembership = {
  conversationId: string;
  lastReadAt: Date | null;
  deletedAt: Date | null;
};

function getUnreadConditions(
  memberships: UnreadMembership[],
): Prisma.MessageWhereInput[] {
  return memberships.map((membership) => {
    const cutoff = getUnreadCutoff(
      membership.lastReadAt,
      membership.deletedAt,
    );

    return {
      conversationId: membership.conversationId,
      ...(cutoff ? { createdAt: { gt: cutoff } } : {}),
    };
  });
}

/**
 * شناسهٔ کاربرانی که کاربر فعلی آن‌ها را mute کرده است.
 */
async function getMutedUserIds(userId: string): Promise<string[]> {
  const mutes = await prisma.mute.findMany({
    where: {
      muterId: userId,
    },
    select: {
      mutedId: true,
    },
  });

  return mutes.map((mute) => mute.mutedId);
}

/**
 * ایجاد شرط فیلتر فرستنده براساس سطح فیلتر کاربر در تنظیمات نوتیفیکیشن
 */
async function getSenderFilterCondition(
  userId: string,
  mutedUserIds: string[],
): Promise<Prisma.MessageWhereInput["sender"] | null> {
  const settings = await prisma.userSettings.findUnique({
    where: { userId },
    select: {
      notifyMessagesFilter: true,
    },
  });

  const filter = settings?.notifyMessagesFilter ?? NotificationFilterLevel.EVERYONE;

  // اگر کلاً اعلان پیام خاموش باشد
  if (filter === NotificationFilterLevel.NONE) {
    return null;
  }

  const baseSenderCondition: Prisma.UserWhereInput = {
    id: {
      notIn: [userId, ...mutedUserIds],
    },
    deletedAt: null,
  };

  // فقط کاربرانی که فالو کرده‌ام
  if (filter === NotificationFilterLevel.FOLLOWING) {
    return {
      ...baseSenderCondition,
      followers: {
        some: {
          followerId: userId,
          status: "ACCEPTED",
        },
      },
    };
  }

  // فقط کاربران دارای تیک تایید (غیر NONE)
  if (filter === NotificationFilterLevel.VERIFIED) {
    return {
      ...baseSenderCondition,
      badge: {
        not: "NONE",
      },
    };
  }

  // حالت پیش‌فرض: EVERYONE
  return baseSenderCondition;
}

/**
 * شمارش پیام‌های خوانده‌نشده با اعمال فیلتر تنظیمات نوتیفیکیشن و Mute.
 */
export async function getUnreadMessagesCount(
  accountId: string,
): Promise<number> {
  const auth = await readAccountSession(accountId);

  if (auth.status !== "AUTHENTICATED") {
    return 0;
  }

  const user = await getCurrentUserById(auth.session.userId);

  if (!user || user.deletedAt) {
    return 0;
  }

  const userId = user.id;

  const memberships = await prisma.userConversation.findMany({
    where: {
      userId,
      isDeleted: false,
      conversation: {
        isGroup: false,
      },
    },
    select: {
      conversationId: true,
      lastReadAt: true,
      deletedAt: true,
    },
  });

  if (memberships.length === 0) {
    return 0;
  }

  const mutedUserIds = await getMutedUserIds(userId);
  const senderCondition = await getSenderFilterCondition(userId, mutedUserIds);

  // اگر فیلتر روی NONE بود یا شرط فرستنده خالی شد
  if (!senderCondition) {
    return 0;
  }

  return prisma.message.count({
    where: {
      OR: getUnreadConditions(memberships),
      sender: senderCondition,
      deletedAt: null,
      userDeletions: {
        none: { userId },
      },
    },
  });
}

/**
 * فهرست گفتگوهای دونفرهٔ فعال کاربر، همراه با شمارندهٔ unread هر گفتگو.
 */
export async function getInboxConversations() {
  const userId = await getCurrentUserId();

  if (!userId) {
    return [];
  }

  const memberships = await prisma.userConversation.findMany({
    where: {
      userId,
      isDeleted: false,
      conversation: {
        isGroup: false,
      },
    },
    select: {
      conversationId: true,
      lastReadAt: true,
      deletedAt: true,
      conversation: {
        select: {
          id: true,
          createdAt: true,
          participants: {
            where: {
              userId: { not: userId },
            },
            select: {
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
          },
          messages: {
            where: {
              deletedAt: null,
              userDeletions: {
                none: { userId },
              },
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 1,
            select: {
              id: true,
              senderId: true,
              content: true,
              mediaUrls: true,
              createdAt: true,
            },
          },
        },
      },
    },
  });

  if (memberships.length === 0) {
    return [];
  }

  const mutedUserIds = await getMutedUserIds(userId);

  const unreadGroups = await prisma.message.groupBy({
    by: ["conversationId"],
    where: {
      OR: getUnreadConditions(memberships),
      senderId: {
        notIn: [userId, ...mutedUserIds],
      },
      deletedAt: null,
      userDeletions: {
        none: { userId },
      },
    },
    _count: {
      _all: true,
    },
  });

  const unreadCountByConversation = new Map(
    unreadGroups.map((group) => [
      group.conversationId,
      group._count._all,
    ]),
  );

  const conversations = memberships.map((membership) => {
    const lastMessage = membership.conversation.messages[0] ?? null;
    const otherParticipant =
      membership.conversation.participants[0]?.user ?? null;

    return {
      id: membership.conversation.id,
      createdAt: membership.conversation.createdAt,
      participant:
        otherParticipant?.deletedAt == null
          ? otherParticipant
          : null,
      lastMessage,
      unreadCount:
        unreadCountByConversation.get(membership.conversationId) ?? 0,
    };
  });

  return conversations.sort((a, b) => {
    const aDate = a.lastMessage?.createdAt ?? a.createdAt;
    const bDate = b.lastMessage?.createdAt ?? b.createdAt;

    return bDate.getTime() - aDate.getTime();
  });
}

/**
 * دریافت آخرین پیام‌های یک گفت‌وگوی دونفره.
 */
export async function getDirectConversationMessages(
  conversationId: string,
  limit = 30,
) {
  const userId = await getCurrentUserId();

  if (!userId) {
    throw new Error("برای دیدن پیام‌ها باید وارد حساب کاربری شوید.");
  }

  const membership = await prisma.userConversation.findUnique({
    where: {
      userId_conversationId: { userId, conversationId },
    },
    select: {
      isDeleted: true,
      conversation: {
        select: { isGroup: true },
      },
    },
  });

  if (!membership || membership.isDeleted) {
    throw new Error("شما عضو این گفتگو نیستید.");
  }

  if (membership.conversation.isGroup) {
    throw new Error("خواندن پیام‌های گروهی هنوز پیاده‌سازی نشده است.");
  }

  const safeLimit = Math.min(
    100,
    Math.max(1, Math.trunc(limit) || 30),
  );

  const messages = await prisma.message.findMany({
    where: {
      conversationId,
      deletedAt: null,
      userDeletions: {
        none: { userId },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: safeLimit,
    select: {
      id: true,
      conversationId: true,
      senderId: true,
      content: true,
      mediaUrls: true,
      createdAt: true,
      sender: {
        select: {
          id: true,
          username: true,
          fullName: true,
          avatarUrl: true,
        },
      },
    },
  });

  return messages.reverse();
}
