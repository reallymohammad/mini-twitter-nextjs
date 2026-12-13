//lib\dm\queries\conversations.ts
import "server-only";

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

function getUnreadCutoff(
  lastReadAt: Date | null,
  deletedAt: Date | null,
): Date | null {
  if (!lastReadAt) return deletedAt;
  if (!deletedAt) return lastReadAt;

  return lastReadAt > deletedAt ? lastReadAt : deletedAt;
}

export async function getConversationsForUser(userId: string) {
  if (!userId || typeof userId !== "string") {
    throw new Error("INVALID_USER_ID");
  }

  const userConversations = await prisma.userConversation.findMany({
    where: { userId, isDeleted: false },
    select: {
      conversationId: true,
      lastReadAt: true,
      deletedAt: true,
      conversation: {
        select: {
          id: true,
          createdAt: true,
          participants: {
            where: { userId: { not: userId } },
            select: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                  username: true,
                  avatarUrl: true,
                  badge: true,
                },
              },
            },
          },
          messages: {
            where: {
              deletedAt: null,
              userDeletions: { none: { userId } },
            },
            take: 1,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            select: {
              id: true,
              content: true,
              mediaUrls: true,
              createdAt: true,
              senderId: true,
            },
          },
        },
      },
    },
    orderBy: {
      conversation: { createdAt: "desc" },
    },
  });

  if (userConversations.length === 0) {
    return [];
  }

  const unreadConditions: Prisma.MessageWhereInput[] =
    userConversations.map((uc) => {
      const cutoff = getUnreadCutoff(uc.lastReadAt, uc.deletedAt);

      return {
        conversationId: uc.conversationId,
        ...(cutoff ? { createdAt: { gt: cutoff } } : {}),
      };
    });

  const unreadGroups = await prisma.message.groupBy({
    by: ["conversationId"],
    where: {
      OR: unreadConditions,
      senderId: { not: userId },
      deletedAt: null,
      userDeletions: { none: { userId } },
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

  return userConversations.map((uc) => {
    const otherParticipant =
      uc.conversation.participants[0]?.user ?? null;

    const latestStoredMessage =
      uc.conversation.messages[0] ?? null;

    const lastMessage =
      latestStoredMessage &&
      (!uc.deletedAt ||
        latestStoredMessage.createdAt > uc.deletedAt)
        ? latestStoredMessage
        : null;

    const unreadCount =
      unreadCountByConversation.get(uc.conversationId) ?? 0;

    return {
      id: uc.conversationId,
      user: otherParticipant
        ? {
            id: otherParticipant.id,
            name: otherParticipant.fullName,
            username: otherParticipant.username,
            image: otherParticipant.avatarUrl,
            badge: otherParticipant.badge,
          }
        : null,
      lastMessage,
      unreadCount,
      hasUnread: unreadCount > 0,
      createdAt: uc.conversation.createdAt,
    };
  });
}
