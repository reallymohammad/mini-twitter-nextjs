"use client";

import { useEffect, useRef } from "react";
import type { MessageCursor } from "@/lib/dm/types";
import { supabase } from "@/lib/supabase/client";
import { bindMessageEvents, type MessageEventHandlers } from "./bindMessageEvents";
import { createReconciler } from "./createReconciler";
import { getInitialCursor } from "./messageUtils";
import type { InitialMessage, RealtimeChannel } from "./types";

interface Options extends Omit<MessageEventHandlers, "isDisposed"> {
  accountId: string;
  initialMessages: InitialMessage[];
  attachChannel: (channel: RealtimeChannel) => void;
  setChannelReady: (ready: boolean) => void;
  detachChannel: (channel: RealtimeChannel) => void;
  flushPendingBroadcasts: () => Promise<void>;
  bindTypingPresence: (
    channel: RealtimeChannel,
    isDisposed: () => boolean
  ) => void;
  clearTypingTimeout: () => void;
}

/** چرخه‌ی عمر کانال: ساخت، اتصال رویدادها، اتصال مجدد و پاک‌سازی */
export function useRealtimeChannel({
  accountId,
  conversationId,
  currentUserId,
  recipientId,
  initialMessages,
  appendOrUpdateMessage,
  removeDeletedMessage,
  removeIfPresent,
  applyReactionUpdate,
  markReadUpTo,
  markAsRead,
  attachChannel,
  setChannelReady,
  detachChannel,
  flushPendingBroadcasts,
  bindTypingPresence,
  clearTypingTimeout,
}: Options) {
  const recoveryCursorRef = useRef<MessageCursor | null>(
    getInitialCursor(initialMessages)
  );

  useEffect(() => {
    let disposed = false;
    const isDisposed = () => disposed;

    const channel = supabase.channel(`dm:${conversationId}`, {
      config: {
        private: false,
        presence: { key: currentUserId },
        broadcast: { self: false, ack: true },
      },
    });

    attachChannel(channel);

    const reconcile = createReconciler({
      accountId,
      conversationId,
      cursorRef: recoveryCursorRef,
      isDisposed,
      onMessage: appendOrUpdateMessage,
    });

    const recover = () => {
      void reconcile();
      void flushPendingBroadcasts();
    };

    const recoverIfVisible = () => {
      if (document.visibilityState === "visible") recover();
    };

    bindMessageEvents(channel, {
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
    });
    bindTypingPresence(channel, isDisposed);

    channel.subscribe((status, error) => {
      if (disposed) return;

      if (status === "SUBSCRIBED") {
        setChannelReady(true);

        void channel
          .track({ online_at: new Date().toISOString() })
          .catch((trackError) => {
            console.error(
              "[DM Realtime] Presence tracking failed:",
              trackError
            );
          });

        void flushPendingBroadcasts();
        void reconcile();
        void markAsRead();
        return;
      }

      setChannelReady(false);

      if (
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT" ||
        status === "CLOSED"
      ) {
        console.error("[DM Realtime] Channel status:", status, error);
      }
    });

    document.addEventListener("visibilitychange", recoverIfVisible);
    window.addEventListener("focus", recoverIfVisible);
    window.addEventListener("online", recover);

    return () => {
      disposed = true;
      detachChannel(channel);
      clearTypingTimeout();

      document.removeEventListener("visibilitychange", recoverIfVisible);
      window.removeEventListener("focus", recoverIfVisible);
      window.removeEventListener("online", recover);

      void supabase.removeChannel(channel);
    };
  }, [
    accountId,
    conversationId,
    currentUserId,
    recipientId,
    appendOrUpdateMessage,
    removeDeletedMessage,
    removeIfPresent,
    applyReactionUpdate,
    markReadUpTo,
    markAsRead,
    attachChannel,
    setChannelReady,
    detachChannel,
    flushPendingBroadcasts,
    bindTypingPresence,
    clearTypingTimeout,
  ]);
}
