import type { DirectMessagePayload, MessageCursor } from "@/lib/dm/types";
import type { InitialMessage, MessageItem } from "./types";

export function comparePositions(
  a: { createdAt: string | Date; id: string },
  b: { createdAt: string | Date; id: string }
) {
  const difference =
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();

  if (difference !== 0) return difference;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function hasValidDate(message: InitialMessage) {
  return !Number.isNaN(new Date(message.createdAt).getTime());
}

export function getInitialCursor(
  messages: InitialMessage[]
): MessageCursor | null {
  const validMessages = messages.filter(
    (message) => typeof message?.id === "string" && hasValidDate(message)
  );

  if (validMessages.length === 0) return null;

  const last = [...validMessages].sort(comparePositions).at(-1)!;

  return {
    createdAt: new Date(last.createdAt).toISOString(),
    id: last.id,
  };
}

export function normalizeMessage(
  raw: InitialMessage | DirectMessagePayload,
  conversationId: string
): MessageItem {
  const text = "text" in raw ? raw.text ?? undefined : undefined;

  return {
    ...raw,
    text,
    id: raw.id,
    senderId: raw.senderId,
    conversationId: raw.conversationId || conversationId,
    content: raw.content ?? text ?? null,
    mediaUrls: Array.isArray(raw.mediaUrls) ? raw.mediaUrls : [],
    createdAt: new Date(raw.createdAt).toISOString(),
    readAt: raw.readAt ?? null,
    isSeen: raw.isSeen ?? Boolean(raw.readAt),
    deletedAt: raw.deletedAt ?? null,
    replyToId: raw.replyToId ?? null,
    replyTo: raw.replyTo ?? null,
    reactions: Array.isArray(raw.reactions) ? raw.reactions : [],
  };
}

export function buildInitialMessages(
  initialMessages: InitialMessage[],
  conversationId: string
): MessageItem[] {
  return initialMessages
    .filter(
      (message) =>
        typeof message?.id === "string" &&
        typeof message?.senderId === "string" &&
        !message.deletedAt &&
        hasValidDate(message)
    )
    .map((message) => normalizeMessage(message, conversationId))
    .sort(comparePositions);
}

/** افزودن پیام جدید یا ادغام آن با نسخه‌ی موجود (بر اساس id یا clientMessageId) */
export function upsertMessage(
  previous: MessageItem[],
  incoming: DirectMessagePayload,
  normalized: MessageItem
): MessageItem[] {
  const isSame = (message: MessageItem) =>
    message.id === normalized.id ||
    (Boolean(incoming.clientMessageId) &&
      message.clientMessageId === incoming.clientMessageId);

  const existing = previous.find(isSame);

  if (!existing) {
    return [...previous, normalized].sort(comparePositions);
  }

  const merged: MessageItem = {
    ...existing,
    ...normalized,
    sendStatus: "sent",
    sendError: null,
    readAt: normalized.readAt ?? existing.readAt,
    isSeen: Boolean(existing.isSeen || normalized.isSeen),
    replyToId:
      incoming.replyToId === undefined
        ? existing.replyToId
        : normalized.replyToId,
    replyTo:
      incoming.replyTo === undefined &&
      (incoming.replyToId === undefined ||
        incoming.replyToId === existing.replyToId)
        ? existing.replyTo
        : normalized.replyTo,
    reactions:
      incoming.reactions === undefined
        ? existing.reactions
        : normalized.reactions,
  };

  return [...previous.filter((message) => !isSame(message)), merged].sort(
    comparePositions
  );
}
