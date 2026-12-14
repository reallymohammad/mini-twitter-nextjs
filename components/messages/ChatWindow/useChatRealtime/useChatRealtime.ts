"use client";

import { useCallback } from "react";
import type { DirectMessagePayload } from "@/lib/dm/types";
import type { UseChatRealtimeOptions } from "./types";
import { useBlockStatus } from "./useBlockStatus";
import { useChannelTransport } from "./useChannelTransport";
import { useConversationActions } from "./useConversationActions";
import { useMessageStore } from "./useMessageStore";
import { useReadReceipts } from "./useReadReceipts";
import { useRealtimeChannel } from "./useRealtimeChannel";
import { useSendQueue } from "./useSendQueue";
import { useTypingPresence } from "./useTypingPresence";

export function useChatRealtime({
  conversationId,
  currentUserId,
  recipientId,
  recipientInitiallyOnline,
  initialMessages,
  locale,
  accountId,
  onMessageReceived,
}: UseChatRealtimeOptions) {
  const store = useMessageStore({
    conversationId,
    currentUserId,
    initialMessages,
    onMessageReceived,
  });
  const { appendOrUpdateMessage } = store;

  const { blockStatus, retryBlockCheck, forceBlock } = useBlockStatus(
    accountId,
    conversationId
  );

  const transport = useChannelTransport(conversationId, store.isDeleted);
  const { broadcastSafely, getReadyChannel } = transport;

  const handleMessageSent = useCallback(
    (message: DirectMessagePayload) => {
      if (message.conversationId !== conversationId) return;

      appendOrUpdateMessage(message);

      void broadcastSafely({
        ...message,
        createdAt: new Date(message.createdAt).toISOString(),
      });
    },
    [appendOrUpdateMessage, broadcastSafely, conversationId]
  );

  const sendQueue = useSendQueue({
    accountId,
    conversationId,
    currentUserId,
    mountedRef: transport.mountedRef,
    setMessages: store.setMessages,
    forceBlock,
    onSent: handleMessageSent,
  });

  // ترتیب مهم است: این هوک باید قبل از useRealtimeChannel فراخوانی شود
  const markAsRead = useReadReceipts({
    accountId,
    conversationId,
    currentUserId,
    getReadyChannel,
  });

  const typingPresence = useTypingPresence({
    conversationId,
    currentUserId,
    recipientId,
    recipientInitiallyOnline,
    blockStatus,
    getReadyChannel,
  });

  useRealtimeChannel({
    accountId,
    conversationId,
    currentUserId,
    recipientId,
    initialMessages,
    appendOrUpdateMessage,
    removeDeletedMessage: store.removeDeletedMessage,
    removeIfPresent: store.removeIfPresent,
    applyReactionUpdate: store.applyReactionUpdate,
    markReadUpTo: store.markReadUpTo,
    markAsRead,
    attachChannel: transport.attachChannel,
    setChannelReady: transport.setChannelReady,
    detachChannel: transport.detachChannel,
    flushPendingBroadcasts: transport.flushPendingBroadcasts,
    bindTypingPresence: typingPresence.bindTypingPresence,
    clearTypingTimeout: typingPresence.clearTypingTimeout,
  });

  const actions = useConversationActions({
    accountId,
    conversationId,
    locale,
    applyReactionUpdate: store.applyReactionUpdate,
  });

  return {
    messages: store.messages,
    isRecipientTyping: typingPresence.isRecipientTyping,
    isRecipientOnline: typingPresence.isRecipientOnline,
    blockStatus,
    retryBlockCheck,
    forceBlock,

    handleMessageSent,
    ...sendQueue,

    handleTypingChange: typingPresence.handleTypingChange,
    ...actions,
  };
}
