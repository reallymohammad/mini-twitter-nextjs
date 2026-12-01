import type { User } from "@prisma/client";

type SafeUserInput = Pick<
  User,
  | "id"
  | "username"
  | "fullName"
  | "email"
  | "avatarUrl"
  | "coverImageUrl"
  | "bio"
  | "location"
  | "website"
  | "isPrivate"
  | "badge"
  | "role"
  | "postsCount"
  | "followersCount"
  | "followingCount"
  | "createdAt"
>;

export function toSafeUser(user: SafeUserInput) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    avatarUrl: user.avatarUrl,
    coverImageUrl: user.coverImageUrl,
    bio: user.bio,
    location: user.location,
    website: user.website,
    isPrivate: user.isPrivate,
    badge: user.badge,
    role: user.role,
    postsCount: user.postsCount,
    followersCount: user.followersCount,
    followingCount: user.followingCount,
    createdAt: user.createdAt.toISOString(),
  };
}

export type SafeUser = ReturnType<typeof toSafeUser>;
