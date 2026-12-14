"use client";

import { useCallback, useRef, useState } from "react";
import type { BlockStatus, RealtimeChannel } from "./types";

interface Options {
  conversationId: string;
  currentUserId: string;
  recipientId: string;
  recipientInitiallyOnline?: boolean;
  blockStatus: BlockStatus;
  getReadyChannel: () => RealtimeChannel | null;
}

/** وضعیت «در حال نوشتن» و «آنلاین بودن» طرف مقابل */
export function useTypingPresence({
  conversationId,
  currentUserId,
  recipientId,
  recipientInitiallyOnline,
  blockStatus,
  getReadyChannel,
}: Options) {
  const [isRecipientTyping, setIsRecipientTyping] = useState(false);
  const [isRecipientOnline, setIsRecipientOnline] = useState(
    Boolean(recipientInitiallyOnline)
  );
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTypingTimeout = useCallback(() => {
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
  }, []);

  const bindTypingPresence = useCallback(
    (channel: RealtimeChannel, isDisposed: () => boolean) => {
      channel.on(
        "broadcast",
        { event: "typing_status" },
        ({ payload }) => {
          if (
            isDisposed() ||
            payload?.conversationId !== conversationId ||
            payload?.userId !== recipientId
          ) {
            return;
          }

          setIsRecipientTyping(Boolean(payload.isTyping));
          clearTypingTimeout();

          if (payload.isTyping) {
            typingTimeoutRef.current = setTimeout(() => {
              setIsRecipientTyping(false);
            }, 3500);
          }
        }
      );

      channel
        .on("presence", { event: "sync" }, () => {
          if (isDisposed()) return;

          setIsRecipientOnline(
            Object.keys(channel.presenceState()).includes(recipientId)
          );
        })
        .on("presence", { event: "join" }, ({ key }) => {
          if (!isDisposed() && key === recipientId) {
            setIsRecipientOnline(true);
          }
        })
        .on("presence", { event: "leave" }, ({ key }) => {
          if (!isDisposed() && key === recipientId) {
            setIsRecipientOnline(false);
          }
        });
    },
    [conversationId, recipientId, clearTypingTimeout]
  );

  const handleTypingChange = useCallback(
    (isTyping: boolean) => {
      if (blockStatus !== "allowed") return;

      const channel = getReadyChannel();
      if (!channel) return;

      void channel
        .send({
          type: "broadcast",
          event: "typing_status",
          payload: { conversationId, userId: currentUserId, isTyping },
        })
        .catch((error) => {
          console.error("[DM Realtime] Typing broadcast failed:", error);
        });
    },
    [blockStatus, conversationId, currentUserId, getReadyChannel]
  );

  return {
    isRecipientTyping,
    isRecipientOnline,
    handleTypingChange,
    bindTypingPresence,
    clearTypingTimeout,
  };
}
