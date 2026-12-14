import type { MutableRefObject } from "react";
import { getMessagesSince } from "@/lib/dm/actions";
import type { DirectMessagePayload, MessageCursor } from "@/lib/dm/types";

interface Options {
  accountId: string;
  conversationId: string;
  cursorRef: MutableRefObject<MessageCursor | null>;
  isDisposed: () => boolean;
  onMessage: (message: DirectMessagePayload) => void;
}

/** بازیابی پیام‌هایی که در زمان قطعی از دست رفته‌اند */
export function createReconciler({
  accountId,
  conversationId,
  cursorRef,
  isDisposed,
  onMessage,
}: Options) {
  let reconciling = false;
  let reconcileAgain = false;

  return async function reconcile() {
    if (reconciling) {
      reconcileAgain = true;
      return;
    }

    reconciling = true;

    try {
      do {
        reconcileAgain = false;
        let hasMore = true;

        while (hasMore && !isDisposed()) {
          const page = await getMessagesSince(
            accountId,
            conversationId,
            cursorRef.current
          );

          if (isDisposed()) return;

          for (const message of page.messages) {
            onMessage(message);
          }

          cursorRef.current = page.nextCursor ?? cursorRef.current;
          hasMore = page.hasMore;

          if (hasMore && !page.nextCursor) {
            console.error(
              "[DM Realtime] Recovery page hasMore=true without nextCursor."
            );
            break;
          }
        }
      } while (reconcileAgain && !isDisposed());
    } catch (error) {
      console.error("[DM Realtime] Message recovery failed:", error);
    } finally {
      reconciling = false;
    }
  };
}
