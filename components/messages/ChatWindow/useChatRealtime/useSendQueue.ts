"use client";

import {
  useCallback,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import { sendDirectMessage } from "@/lib/dm/actions";
import type { DirectMessagePayload } from "@/lib/dm/types";
import { comparePositions } from "./messageUtils";
import type { MessageItem, QueuedMessageInput } from "./types";

interface Options {
  accountId: string;
  conversationId: string;
  currentUserId: string;
  mountedRef: MutableRefObject<boolean>;
  setMessages: Dispatch<SetStateAction<MessageItem[]>>;
  forceBlock: () => void;
  onSent: (message: DirectMessagePayload) => void;
}

/** ارسال ترتیبی پیام‌ها با نمایش خوش‌بینانه، تلاش مجدد و حذف */
export function useSendQueue({
  accountId,
  conversationId,
  currentUserId,
  mountedRef,
  setMessages,
  forceBlock,
  onSent,
}: Options) {
  const sendQueueRef = useRef<string[]>([]);
  const sendPayloadsRef = useRef(new Map<string, QueuedMessageInput>());
  const activeSendIdsRef = useRef<Set<string>>(new Set());
  const processingRef = useRef(false);

  const markFailed = useCallback(
    (clientMessageId: string, sendError: string) => {
      setMessages((previous) =>
        previous.map((message) =>
          message.clientMessageId === clientMessageId &&
          message.sendStatus !== "sent"
            ? { ...message, sendStatus: "failed", sendError }
            : message
        )
      );
    },
    [setMessages]
  );

  const runSendQueue = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;

    try {
      while (mountedRef.current && sendQueueRef.current.length > 0) {
        const clientMessageId = sendQueueRef.current.shift();
        if (!clientMessageId) continue;

        const payload = sendPayloadsRef.current.get(clientMessageId);

        if (!payload) {
          activeSendIdsRef.current.delete(clientMessageId);
          continue;
        }

        try {
          const result = await sendDirectMessage({
            accountId,
            conversationId,
            clientMessageId: payload.clientMessageId,
            content: payload.content,
            replyToId: payload.replyToId,
            mediaUrls: payload.mediaUrls,
          });

          if (!mountedRef.current) return;

          if (result.status === "blocked") {
            forceBlock();
            markFailed(clientMessageId, "Message blocked.");
            continue;
          }

          sendPayloadsRef.current.delete(clientMessageId);

          onSent({
            ...result.message,
            clientMessageId,
            sendStatus: "sent" as const,
            sendError: null,
          });
        } catch (error) {
          console.error("[DM Queue] Message send failed:", error);

          if (mountedRef.current) {
            markFailed(
              clientMessageId,
              error instanceof Error
                ? error.message
                : "Failed to send message."
            );
          }
        } finally {
          activeSendIdsRef.current.delete(clientMessageId);
        }
      }
    } finally {
      processingRef.current = false;
    }
  }, [
    accountId,
    conversationId,
    mountedRef,
    forceBlock,
    markFailed,
    onSent,
  ]);

  const enqueueMessage = useCallback(
    (input: QueuedMessageInput) => {
      if (
        !input.clientMessageId ||
        sendPayloadsRef.current.has(input.clientMessageId)
      ) {
        return;
      }

      const payload: QueuedMessageInput = {
        ...input,
        content: input.content.trim(),
        mediaUrls: input.mediaUrls ?? [],
      };

      if (!payload.content && payload.mediaUrls.length === 0) return;

      sendPayloadsRef.current.set(payload.clientMessageId, payload);
      activeSendIdsRef.current.add(payload.clientMessageId);

      const optimisticMessage: MessageItem = {
        id: `local:${payload.clientMessageId}`,
        clientMessageId: payload.clientMessageId,
        conversationId,
        senderId: currentUserId,
        content: payload.content || null,
        mediaUrls: payload.mediaUrls,
        createdAt: new Date().toISOString(),
        readAt: null,
        isSeen: false,
        deletedAt: null,
        replyToId: payload.replyToId,
        replyTo: null,
        reactions: [],
        sendStatus: "sending",
        sendError: null,
      };

      setMessages((previous) =>
        previous.some(
          (message) => message.clientMessageId === payload.clientMessageId
        )
          ? previous
          : [...previous, optimisticMessage].sort(comparePositions)
      );

      sendQueueRef.current.push(payload.clientMessageId);
      void runSendQueue();
    },
    [conversationId, currentUserId, setMessages, runSendQueue]
  );

  const retryMessage = useCallback(
    (clientMessageId: string) => {
      if (
        !sendPayloadsRef.current.has(clientMessageId) ||
        activeSendIdsRef.current.has(clientMessageId)
      ) {
        return;
      }

      activeSendIdsRef.current.add(clientMessageId);

      setMessages((previous) =>
        previous.map((message) =>
          message.clientMessageId === clientMessageId
            ? { ...message, sendStatus: "sending", sendError: null }
            : message
        )
      );

      sendQueueRef.current.push(clientMessageId);
      void runSendQueue();
    },
    [setMessages, runSendQueue]
  );

  const deleteFailedMessage = useCallback(
    (clientMessageId: string) => {
      if (activeSendIdsRef.current.has(clientMessageId)) return;

      sendQueueRef.current = sendQueueRef.current.filter(
        (id) => id !== clientMessageId
      );
      sendPayloadsRef.current.delete(clientMessageId);

      setMessages((previous) =>
        previous.filter(
          (message) => message.clientMessageId !== clientMessageId
        )
      );
    },
    [setMessages]
  );

  return { enqueueMessage, retryMessage, deleteFailedMessage };
}
