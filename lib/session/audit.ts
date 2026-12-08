
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

export type AuthEventData =
  Prisma.AuthEventUncheckedCreateInput;

type AuthEventWriter = Pick<
  Prisma.TransactionClient,
  "authEvent"
>;

/**
 * Transactional audit event.
 * The caller's transaction is responsible for commit/rollback.
 */
export async function createAuthEvent(
  writer: AuthEventWriter,
  data: AuthEventData,
): Promise<void> {
  await writer.authEvent.create({ data });
}

/**
 * Best-effort audit event for non-critical logging.
 * A logging failure must not invalidate the primary operation.
 */
export async function logAuthEvent(
  data: AuthEventData,
): Promise<void> {
  await prisma.authEvent.create({ data }).catch(() => null);
}
