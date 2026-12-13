
import "server-only";

import { prisma } from "@/lib/prisma";

export async function getConversationDetailsForUser(
  userId: string,
  conversationId: string,
) {
  if (
    !userId ||
    typeof userId !== "string" ||
    typeof conversationId !== "string" ||
    !conversationId
  ) {
    return null;
  }

  const membership = await prisma.userConversation.findUnique({
    where: {
      userId_conversationId: {
        userId,
        conversationId,
      },
    },
    select: {
      isDeleted: true,
      deletedAt: true,
    },
  });

  if (!membership || membership.isDeleted) {
    return null;
  }

  const currentUserSettings = await prisma.userSettings.findUnique({
    where: { userId },
    select: { showReadReceipts: true },
  });

  const myReadReceiptsEnabled =
    currentUserSettings?.showReadReceipts ?? true;

  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      participants: {
        include: {
          user: {
            select: {
              id: true,
              username: true,
              fullName: true,
              avatarUrl: true,
              settings: {
                select: { showReadReceipts: true },
              },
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
          ...(membership.deletedAt
            ? { createdAt: { gt: membership.deletedAt } }
            : {}),
        },
        orderBy: [
          { createdAt: "asc" },
          { id: "asc" },
        ],
        include: {
          sender: {
            select: {
              id: true,
              username: true,
              fullName: true,
              avatarUrl: true,
            },
          },
          replyTo: {
            select: {
              id: true,
              content: true,
              mediaUrls: true,
              senderId: true,
              deletedAt: true,
              sender: {
                select: {
                  id: true,
                  username: true,
                  fullName: true,
                },
              },
            },
          },
          reactions: {
            select: {
              userId: true,
              emoji: true,
            },
          },
        },
      },
    },
  });

  if (!conversation) {
    return null;
  }

  const otherParticipant = conversation.participants.find(
    (participant) => participant.userId !== userId,
  );

  const otherReadReceiptsEnabled =
    otherParticipant?.user.settings?.showReadReceipts ?? true;

  const shouldShowSeen =
    myReadReceiptsEnabled && otherReadReceiptsEnabled;

  const otherLastReadAt = shouldShowSeen
    ? otherParticipant?.lastReadAt
    : null;

  const messagesWithSeen = conversation.messages.map((msg) => ({
    ...msg,
    isSeen: Boolean(
      msg.senderId === userId &&
        otherLastReadAt &&
        msg.createdAt <= otherLastReadAt,
    ),
  }));

  return {
    ...conversation,
    otherUser: otherParticipant?.user ?? null,
    messages: messagesWithSeen,
  };
}
