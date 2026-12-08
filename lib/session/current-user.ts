
import "server-only";

import type { Prisma } from "@prisma/client";
import type { AccountSlot } from "./types";

import { prisma } from "@/lib/prisma";
import { readActiveSession } from "./lifecycle";

/**
 * Backward-compatible User projection.
 *
 * Deliberately excludes passwordHash.
 * This is a server-side projection and should not be passed
 * directly to Client Components.
 */
const CURRENT_USER_SELECT = {
  id: true,
  username: true,
  fullName: true,
  email: true,
  avatarUrl: true,
  coverImageUrl: true,
  bio: true,
  birthDate: true,
  location: true,
  website: true,
  isPrivate: true,
  badge: true,
  role: true,
  postsCount: true,
  followersCount: true,
  followingCount: true,
  createdAt: true,
  deletedAt: true,
} satisfies Prisma.UserSelect;

export type CurrentUser = Prisma.UserGetPayload<{
  select: typeof CURRENT_USER_SELECT;
}>;

export type CurrentAccountContext = {
  user: CurrentUser;
  sessionId: string;
  deviceAccountId: string;
  slot: AccountSlot;
};

/**
 * Backward-compatible adapter.
 *
 * Uses Session Core as the authentication source.
 * Does not mutate cookies.
 * Does not fall back to another account.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const auth = await readActiveSession();

  if (auth.status !== "AUTHENTICATED") {
    return null;
  }

  return getCurrentUserById(auth.session.userId);
}

/**
 * Retrieves a user by ID.
 *
 * This function does not authenticate the caller.
 * Use it only in trusted server-side code after authorization,
 * or in explicitly authorized internal workflows.
 */
export async function getCurrentUserById(
  userId: string,
): Promise<CurrentUser | null> {
  return prisma.user.findFirst({
    where: {
      id: userId,
      deletedAt: null,
    },
    select: CURRENT_USER_SELECT,
  });
}

/**
 * Returns the authenticated user and the active DeviceAccount context.
 *
 * Uses the active Session as the only authentication source.
 * Does not mutate cookies.
 * Never falls back to another slot.
 */
export async function getCurrentAccountContext(): Promise<CurrentAccountContext | null> {
  const auth = await readActiveSession();

  if (auth.status !== "AUTHENTICATED") {
    return null;
  }

  const deviceAccountId = auth.session.deviceAccountId;

  if (!deviceAccountId) {
    return null;
  }

  const user = await getCurrentUserById(auth.session.userId);

  if (!user) {
    return null;
  }

  return {
    user,
    sessionId: auth.session.id,
    deviceAccountId,
    slot: auth.session.slot,
  };
}
