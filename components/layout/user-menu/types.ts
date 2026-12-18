export type SessionUser = {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  slot: string;
  isActive: boolean;
};

export type InitialUser = {
  username: string;
  avatarUrl?: string | null;
  fullName: string;
  followersCount: number;
  followingCount: number;
};

export type TriggerUser = {
  username: string;
  fullName: string;
  avatarUrl: string | null;
  followersCount: number;
  followingCount: number;
};

export interface UserMenuVariantProps {
  initialUser: InitialUser;
  activeSessionId: string | null;
  deviceAccountId: string;
}

export interface UserMenuProps extends UserMenuVariantProps {
  variant?: "desktop" | "mobile";
}
