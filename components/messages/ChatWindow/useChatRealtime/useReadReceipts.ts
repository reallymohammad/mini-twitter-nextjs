"use client";

import { useCallback, useEffect } from "react";
import { markConversationAsRead } from "@/lib/dm/actions";
import type { RealtimeChannel } from "./types";

interface Options {
  accountId: string;
  conversationId: string;
  currentUserId: string;
  getReadyChannel: () => RealtimeChannel | null;
}

export function useReadReceipts({
  accountId,
  conversationId,
  currentUserId,
  getReadyChannel,
}: Options) {
  const handleMarkAsRead = useCallback(async () => {
    try {
      const result = await markConversationAsRead(accountId, conversationId);
      // اگر کاربر رسید را خاموش کرده باشد (result === null)، نوتیس ارسال نمی‌شود
      if (!result || !result.lastReadAt) return;

      const channel = getReadyChannel();
      if (!channel) return;

      const status = await channel.send({
        type: "broadcast",
        event: "read_notice",
        payload: {
          conversationId,
          readerId: currentUserId,
          readAt: new Date(result.lastReadAt).toISOString(),
        },
      });

      if (status !== "ok") {
        console.warn(
          "[DM Realtime] Read notice was not acknowledged:",
          status
        );
      }
    } catch (error) {
      console.error("[DM Realtime] Failed to mark as read:", error);
    }
  }, [accountId, conversationId, currentUserId, getReadyChannel]);

  useEffect(() => {
    void handleMarkAsRead();
  }, [handleMarkAsRead]);

  return handleMarkAsRead;
}
