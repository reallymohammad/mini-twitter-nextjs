//lib\dm\actions\conversations.ts
"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import {
  requireAccountUserId,
  makeParticipantsKey,
  assertNoBlock,
  canStartConversation,
} from "./helpers";

export async function startDirectConversation(
  accountId: string,
  targetUserId: string,
) {
  const senderId = await requireAccountUserId(accountId);

  if (!targetUserId || typeof targetUserId !== "string") {
    throw new Error("شناسهٔ کاربر مقصد معتبر نیست.");
  }

  if (senderId === targetUserId) {
    throw new Error("نمی‌توانید با خودتان گفتگو شروع کنید.");
  }

  const participantsKey = makeParticipantsKey(senderId, targetUserId);

  return prisma.$transaction(async (tx) => {
    const recipient = await tx.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        deletedAt: true,
        settings: { select: { dmPermission: true } },
      },
    });

    if (!recipient || recipient.deletedAt) {
      throw new Error("این کاربر پیدا نشد.");
    }

    await assertNoBlock(tx, senderId, targetUserId);

    const existing = await tx.conversation.findUnique({
      where: { participantsKey },
      select: { id: true },
    });

    if (existing) {
      await tx.userConversation.upsert({
        where: {
          userId_conversationId: {
            userId: senderId,
            conversationId: existing.id,
          },
        },
        create: {
          userId: senderId,
          conversationId: existing.id,
          isDeleted: false,
          deletedAt: null,
        },
        update: { isDeleted: false },
      });

      return { conversationId: existing.id };
    }

    const permission = recipient.settings?.dmPermission ?? "EVERYONE";

    const allowed = await canStartConversation(
      tx,
      senderId,
      targetUserId,
      permission,
    );

    if (!allowed) {
      throw new Error("این کاربر دریافت پیام از شما را مجاز نکرده است.");
    }

    const conversation = await tx.conversation.create({
      data: {
        isGroup: false,
        participantsKey,
        participants: {
          create: [{ userId: senderId }, { userId: targetUserId }],
        },
      },
      select: { id: true },
    });

    return { conversationId: conversation.id };
  });
}






export async function deleteConversation(
  accountId: string,
  conversationId: string,
) {
  const userId = await requireAccountUserId(accountId);

  if (!conversationId || typeof conversationId !== "string") {
    throw new Error("شناسهٔ گفتگو نامعتبر است.");
  }

  const membership = await prisma.userConversation.findUnique({
    where: {
      userId_conversationId: {
        userId,
        conversationId,
      },
    },
    select: { isDeleted: true },
  });

  if (!membership) {
    throw new Error("این گفتگو در دسترس نیست.");
  }

  if (!membership.isDeleted) {
    const deletedAt = new Date();

    await prisma.userConversation.updateMany({
      where: {
        userId,
        conversationId,
        isDeleted: false,
      },
      data: {
        isDeleted: true,
        deletedAt,
        lastReadAt: deletedAt,
      },
    });
  }

revalidatePath("/[locale]/a/[accountId]/messages", "layout");

  return {
    success: true,
    conversationId,
  };
}

export async function getConversationBlockStatus(
  accountId: string,
  conversationId: string,
) {
const userId = await requireAccountUserId(accountId);
  if (!conversationId || typeof conversationId !== "string") {
    throw new Error("شناسهٔ گفتگو معتبر نیست.");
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
      conversation: {
        select: {
          isGroup: true,
          participants: {
            select: { userId: true },
          },
        },
      },
    },
  });

  if (!membership || membership.isDeleted) {
    throw new Error("این گفتگو در دسترس نیست.");
  }

  const participants = membership.conversation.participants;

  if (
    membership.conversation.isGroup ||
    participants.length !== 2
  ) {
    throw new Error(
      "این بررسی فقط برای گفتگوی دونفره است.",
    );
  }

  const recipient = participants.find(
    (participant) => participant.userId !== userId,
  );

  if (!recipient) {
    throw new Error("کاربر مقصد پیدا نشد.");
  }

  const block = await prisma.block.findFirst({
    where: {
      OR: [
        {
          blockerId: userId,
          blockedId: recipient.userId,
        },
        {
          blockerId: recipient.userId,
          blockedId: userId,
        },
      ],
    },
    select: { blockerId: true },
  });

  return { blocked: Boolean(block) };
}
