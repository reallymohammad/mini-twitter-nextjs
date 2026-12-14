"use client";

import { useCallback, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteConversation, toggleMessageReaction } from "@/lib/dm/actions";
import type { ReactionUpdate } from "./types";

interface Options {
  accountId: string;
  conversationId: string;
  locale: string;
  applyReactionUpdate: (update: ReactionUpdate) => void;
}

/** اکشن‌های کاربر: واکنش به پیام و حذف گفتگو */
export function useConversationActions({
  accountId,
  conversationId,
  locale,
  applyReactionUpdate,
}: Options) {
  const router = useRouter();
  const [isDeletingConversation, startDeleteTransition] = useTransition();

  const handleToggleReaction = useCallback(
    async (messageId: string, emoji: string) => {
      const result = await toggleMessageReaction(accountId, messageId, emoji);
      applyReactionUpdate(result);
      return result;
    },
    [accountId, applyReactionUpdate]
  );

  const handleDeleteConversation = useCallback(() => {
    startDeleteTransition(async () => {
      try {
        await deleteConversation(accountId, conversationId);
        router.push(`/${locale}/a/${accountId}/messages`);
        router.refresh();
      } catch (error) {
        console.error("Failed to delete conversation:", error);
      }
    });
  }, [accountId, conversationId, locale, router]);

  return {
    handleToggleReaction,
    handleDeleteConversation,
    isDeletingConversation,
  };
}
