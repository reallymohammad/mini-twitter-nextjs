import type { DirectMessagePayload } from "@/lib/dm/types";
import type { RealtimeChannel, ReactionUpdate } from "./types";

export interface MessageEventHandlers {
  conversationId: string;
  currentUserId: string;
  recipientId: string;
  isDisposed: () => boolean;
  appendOrUpdateMessage: (message: DirectMessagePayload) => void;
  removeDeletedMessage: (messageId: string) => void;
  removeIfPresent: (messageId: string) => void;
  applyReactionUpdate: (update: ReactionUpdate) => void;
  markReadUpTo: (readAt: string) => void;
  markAsRead: () => Promise<void>;
}

/** اتصال رویدادهای پیام (broadcast و postgres_changes) به کانال */
export function bindMessageEvents(
  channel: RealtimeChannel,
  {
    conversationId,
    currentUserId,
    recipientId,
    isDisposed,
    appendOrUpdateMessage,
    removeDeletedMessage,
    removeIfPresent,
    applyReactionUpdate,
    markReadUpTo,
    markAsRead,
  }: MessageEventHandlers
) {
  const receiveNewMessage = (message: DirectMessagePayload) => {
    appendOrUpdateMessage(message);
    if (message.senderId !== currentUserId) void markAsRead();
  };

  channel.on("broadcast", { event: "new_message" }, ({ payload }) => {
    if (isDisposed()) return;

    const message = payload as DirectMessagePayload | undefined;
    if (message?.conversationId !== conversationId) return;

    receiveNewMessage(message);
  });

  channel.on(
    "broadcast",
    { event: "message_reaction_updated" },
    ({ payload }) => {
      if (isDisposed()) return;

      const reaction = payload as Partial<
        ReactionUpdate & { conversationId: string }
      > | undefined;

      if (
        reaction?.conversationId !== conversationId ||
        typeof reaction.messageId !== "string" ||
        typeof reaction.userId !== "string"
      ) {
        return;
      }

      applyReactionUpdate({
        messageId: reaction.messageId,
        userId: reaction.userId,
        emoji: typeof reaction.emoji === "string" ? reaction.emoji : null,
      });
    }
  );

  channel.on("broadcast", { event: "message_deleted" }, ({ payload }) => {
    if (isDisposed()) return;

    const deletion = payload as
      | { conversationId?: string; messageId?: string }
      | undefined;

    if (
      deletion?.conversationId !== conversationId ||
      typeof deletion.messageId !== "string" ||
      !deletion.messageId
    ) {
      return;
    }

    removeDeletedMessage(deletion.messageId);
  });

  channel.on("broadcast", { event: "read_notice" }, ({ payload }) => {
    if (isDisposed()) return;

    const notice = payload as
      | { conversationId?: string; readerId?: string; readAt?: string }
      | undefined;

    if (
      notice?.conversationId !== conversationId ||
      notice.readerId !== recipientId ||
      !notice.readAt
    ) {
      return;
    }

    markReadUpTo(notice.readAt);
  });

  channel
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "Message",
        filter: `conversationId=eq.${conversationId}`,
      },
      ({ new: row }) => {
        if (isDisposed()) return;

        const message = row as unknown as DirectMessagePayload;
        if (message?.conversationId !== conversationId) return;

        receiveNewMessage(message);
      }
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "Message",
        filter: `conversationId=eq.${conversationId}`,
      },
      ({ new: row }) => {
        if (isDisposed()) return;

        const message = row as unknown as DirectMessagePayload;
        if (message?.conversationId === conversationId) {
          appendOrUpdateMessage(message);
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "DELETE", schema: "public", table: "Message" },
      ({ old: row }) => {
        if (isDisposed()) return;

        const deletedId = (row as { id?: string })?.id;
        if (deletedId) removeIfPresent(deletedId);
      }
    );
}
