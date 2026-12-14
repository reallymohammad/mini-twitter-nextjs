"use client";

import { useCallback, useRef } from "react";
import type { DirectMessagePayload } from "@/lib/dm/types";
import type { RealtimeChannel } from "./types";

/** نگهداری کانال فعال و صف broadcast پیام‌ها */
export function useChannelTransport(
  conversationId: string,
  isDeleted: (messageId: string) => boolean
) {
  const channelRef = useRef<RealtimeChannel | null>(null);
  const flushingChannelRef = useRef<RealtimeChannel | null>(null);
  const channelReadyRef = useRef(false);
  const mountedRef = useRef(false);
  const pendingBroadcastsRef = useRef<DirectMessagePayload[]>([]);

  const attachChannel = useCallback((channel: RealtimeChannel) => {
    mountedRef.current = true;
    channelRef.current = channel;
    channelReadyRef.current = false;
  }, []);

  const setChannelReady = useCallback((ready: boolean) => {
    channelReadyRef.current = ready;
  }, []);

  const detachChannel = useCallback((channel: RealtimeChannel) => {
    mountedRef.current = false;
    channelReadyRef.current = false;
    pendingBroadcastsRef.current = [];

    if (channelRef.current === channel) channelRef.current = null;
    if (flushingChannelRef.current === channel) {
      flushingChannelRef.current = null;
    }
  }, []);

  const getReadyChannel = useCallback(
    () => (channelReadyRef.current ? channelRef.current : null),
    []
  );

  const enqueueBroadcast = useCallback(
    (message: DirectMessagePayload) => {
      if (
        !mountedRef.current ||
        message.conversationId !== conversationId ||
        isDeleted(message.id)
      ) {
        return;
      }

      const queue = pendingBroadcastsRef.current;
      if (queue.some((queued) => queued.id === message.id)) return;

      queue.push(message);

      if (queue.length > 50) {
        queue.shift();
        console.warn(
          "[DM Realtime] Pending broadcast queue reached its limit."
        );
      }
    },
    [conversationId, isDeleted]
  );

  const flushPendingBroadcasts = useCallback(async () => {
    const channel = channelRef.current;

    if (
      !mountedRef.current ||
      !channelReadyRef.current ||
      !channel ||
      flushingChannelRef.current === channel
    ) {
      return;
    }

    flushingChannelRef.current = channel;

    try {
      while (
        mountedRef.current &&
        channelReadyRef.current &&
        channelRef.current === channel &&
        pendingBroadcastsRef.current.length > 0
      ) {
        const next = pendingBroadcastsRef.current[0];

        if (isDeleted(next.id)) {
          pendingBroadcastsRef.current.shift();
          continue;
        }

        try {
          const status = await channel.send({
            type: "broadcast",
            event: "new_message",
            payload: next,
          });

          if (status !== "ok") {
            console.error(
              "[DM Realtime] Queued broadcast was not acknowledged:",
              status,
              next.id
            );
            break;
          }

          if (!mountedRef.current || channelRef.current !== channel) break;

          if (pendingBroadcastsRef.current[0] === next) {
            pendingBroadcastsRef.current.shift();
          }
        } catch (error) {
          console.error("[DM Realtime] Queued broadcast failed:", error);
          break;
        }
      }
    } finally {
      if (flushingChannelRef.current === channel) {
        flushingChannelRef.current = null;
      }
    }
  }, [isDeleted]);

  const broadcastSafely = useCallback(
    async (message: DirectMessagePayload) => {
      if (
        !mountedRef.current ||
        message.conversationId !== conversationId ||
        isDeleted(message.id)
      ) {
        return;
      }

      const channel = channelRef.current;

      if (
        !channelReadyRef.current ||
        !channel ||
        pendingBroadcastsRef.current.length > 0 ||
        flushingChannelRef.current === channel
      ) {
        enqueueBroadcast(message);
        void flushPendingBroadcasts();
        return;
      }

      try {
        const status = await channel.send({
          type: "broadcast",
          event: "new_message",
          payload: message,
        });

        if (status !== "ok") {
          console.error(
            "[DM Realtime] Broadcast was not acknowledged:",
            status,
            message.id
          );
          enqueueBroadcast(message);
        }
      } catch (error) {
        console.error("[DM Realtime] Broadcast failed:", error);
        enqueueBroadcast(message);
      }
    },
    [conversationId, isDeleted, enqueueBroadcast, flushPendingBroadcasts]
  );

  return {
    mountedRef,
    attachChannel,
    setChannelReady,
    detachChannel,
    getReadyChannel,
    flushPendingBroadcasts,
    broadcastSafely,
  };
}
