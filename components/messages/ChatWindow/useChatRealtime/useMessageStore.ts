"use client";

import { useCallback, useRef, useState } from "react";
import type { DirectMessagePayload } from "@/lib/dm/types";
import {
  buildInitialMessages,
  normalizeMessage,
  upsertMessage,
} from "./messageUtils";
import type { InitialMessage, MessageItem, ReactionUpdate } from "./types";

interface Options {
  conversationId: string;
  currentUserId: string;
  initialMessages: InitialMessage[];
  onMessageReceived: (message: DirectMessagePayload) => void;
}

export function useMessageStore({
  conversationId,
  currentUserId,
  initialMessages,
  onMessageReceived,
}: Options) {
  const [messages, setMessages] = useState<MessageItem[]>(() =>
    buildInitialMessages(initialMessages, conversationId)
  );
  const deletedMessageIdsRef = useRef<Set<string>>(new Set());

  const isDeleted = useCallback(
    (messageId: string) => deletedMessageIdsRef.current.has(messageId),
    []
  );

  const removeDeletedMessage = useCallback((messageId: string) => {
    if (!messageId) return;

    deletedMessageIdsRef.current.add(messageId);
    setMessages((previous) =>
      previous.filter((message) => message.id !== messageId)
    );
  }, []);

  // برای رویداد DELETE دیتابیس که فیلتر گفتگو ندارد
  const removeIfPresent = useCallback((messageId: string) => {
    setMessages((previous) => {
      if (!previous.some((message) => message.id === messageId)) {
        return previous;
      }

      deletedMessageIdsRef.current.add(messageId);
      return previous.filter((message) => message.id !== messageId);
    });
  }, []);

  const appendOrUpdateMessage = useCallback(
    (incoming: DirectMessagePayload) => {
      if (
        !incoming ||
        typeof incoming.id !== "string" ||
        !incoming.id ||
        incoming.conversationId !== conversationId
      ) {
        return;
      }

      if (incoming.deletedAt) {
        removeDeletedMessage(incoming.id);
        return;
      }

      if (deletedMessageIdsRef.current.has(incoming.id)) return;

      const normalized = normalizeMessage(incoming, conversationId);

      setMessages((previous) =>
        deletedMessageIdsRef.current.has(normalized.id)
          ? previous
          : upsertMessage(previous, incoming, normalized)
      );

      onMessageReceived(incoming);
    },
    [conversationId, onMessageReceived, removeDeletedMessage]
  );

  const applyReactionUpdate = useCallback((input: ReactionUpdate) => {
    setMessages((previous) =>
      previous.map((message) => {
        if (message.id !== input.messageId) return message;

        const reactions = (message.reactions ?? []).filter(
          (reaction) => reaction.userId !== input.userId
        );

        if (input.emoji) {
          reactions.push({ userId: input.userId, emoji: input.emoji });
        }

        return { ...message, reactions };
      })
    );
  }, []);

  const markReadUpTo = useCallback(
    (readAt: string) => {
      const readTime = new Date(readAt).getTime();
      if (Number.isNaN(readTime)) return;

      setMessages((previous) =>
        previous.map((message) =>
          message.senderId === currentUserId &&
          new Date(message.createdAt).getTime() <= readTime
            ? { ...message, readAt, isSeen: true }
            : message
        )
      );
    },
    [currentUserId]
  );

  return {
    messages,
    setMessages,
    isDeleted,
    removeDeletedMessage,
    removeIfPresent,
    appendOrUpdateMessage,
    applyReactionUpdate,
    markReadUpTo,
  };
}
