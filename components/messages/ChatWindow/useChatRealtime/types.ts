import type {
  DirectMessagePayload,
  DirectMessageReactionPayload,
} from "@/lib/dm/types";
import type { supabase } from "@/lib/supabase/client";

export interface MessageItem extends DirectMessagePayload {
  text?: string;
  reactions?: DirectMessageReactionPayload[];
}

export type InitialMessage = Omit<
  Partial<DirectMessagePayload>,
  "createdAt"
> & {
  id: string;
  senderId: string;
  createdAt: string | Date;
  text?: string | null;
  reactions?: DirectMessageReactionPayload[];
};

export type BlockStatus = "checking" | "blocked" | "allowed" | "error";

export interface UseChatRealtimeOptions {
  conversationId: string;
  currentUserId: string;
  recipientId: string;
  recipientInitiallyOnline?: boolean;
  initialMessages: InitialMessage[];
  locale: string;
  accountId: string;
  onMessageReceived: (message: DirectMessagePayload) => void;
}

export interface QueuedMessageInput {
  clientMessageId: string;
  content: string;
  replyToId: string | null;
  mediaUrls: string[];
}

export type RealtimeChannel = ReturnType<typeof supabase.channel>;

export interface ReactionUpdate {
  messageId: string;
  userId: string;
  emoji: string | null;
}
