// ib/dm/actions/dm/helpers.ts
import type { Prisma } from "@prisma/client";

export class BlockedConversationError extends Error {
  constructor() {
    super("به‌دلیل تنظیمات بلاک، این گفتگو در دسترس نیست.");
    this.name = "BlockedConversationError";
  }
}


export function makeParticipantsKey(userAId: string, userBId: string): string {
  return [userAId, userBId].sort().join(":");
}

export async function assertNoBlock(
  db: Prisma.TransactionClient,
  userAId: string,
  userBId: string,
): Promise<void> {
  const block = await db.block.findFirst({
    where: {
      OR: [
        { blockerId: userAId, blockedId: userBId },
        { blockerId: userBId, blockedId: userAId },
      ],
    },
    select: { blockerId: true },
  });

  if (block) {
    throw new BlockedConversationError();
  }
}

export async function canStartConversation(
  db: Prisma.TransactionClient,
  senderId: string,
  recipientId: string,
  permission: string,
): Promise<boolean> {
  if (permission === "EVERYONE") return true;
  if (permission === "NOBODY") return false;

  const [senderFollowsRecipient, recipientFollowsSender] = await Promise.all([
    db.follow.findFirst({
      where: { followerId: senderId, followingId: recipientId, status: "ACCEPTED" },
      select: { followerId: true },
    }),
    db.follow.findFirst({
      where: { followerId: recipientId, followingId: senderId, status: "ACCEPTED" },
      select: { followerId: true },
    }),
  ]);

  if (permission === "FOLLOWERS") return Boolean(senderFollowsRecipient);
  if (permission === "FOLLOWING") return Boolean(recipientFollowsSender);
  if (permission === "MUTUALS") return Boolean(senderFollowsRecipient && recipientFollowsSender);

  return false;
}
import { readAccountSession } from "@/lib/session/guards/accountGuard";

export async function requireAccountUserId(
  accountId: string,
): Promise<string> {
  if (!accountId || typeof accountId !== "string") {
    throw new Error("INVALID_ACCOUNT_ID");
  }

  const auth = await readAccountSession(accountId);

  switch (auth.status) {
    case "AUTHENTICATED":
      return auth.session.userId;

    case "UNAUTHENTICATED":
    case "REAUTH_REQUIRED":
      throw new Error("AUTH_REQUIRED");

    case "ACCOUNT_MISMATCH":
      throw new Error("ACCOUNT_MISMATCH");

    case "ROTATION_IN_PROGRESS":
      throw new Error("SESSION_ROTATION_IN_PROGRESS");

    case "INSTALLATION_CONFLICT":
      throw new Error("INSTALLATION_CONFLICT");

    case "TEMPORARY_ERROR":
      throw new Error("SESSION_TEMPORARILY_UNAVAILABLE");
  }
}