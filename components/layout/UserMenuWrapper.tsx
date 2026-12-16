
"use client";

import { useEffect } from "react";
import UserMenu from "./UserMenu";
import { useCurrentUserContext } from "@/lib/hooks/useCurrentUser";

interface UserMenuWrapperProps {
  variant?: "desktop" | "mobile";
}

export default function UserMenuWrapper({
  variant = "desktop",
}: UserMenuWrapperProps) {  const { status, account, refresh } = useCurrentUserContext();

  useEffect(() => {
    function handleAccountSwitched() {
      void refresh();
    }

    window.addEventListener("account-switched", handleAccountSwitched);

    return () => {
      window.removeEventListener(
        "account-switched",
        handleAccountSwitched,
      );
    };
  }, [refresh]);

  if (status !== "authenticated" || !account) {
    return null;
  }

  return (
    <UserMenu
      initialUser={{
        username: account.user.username,
        fullName:
          account.user.fullName ?? account.user.username,
        avatarUrl: account.user.avatarUrl,
        followersCount: account.user.followersCount,
followingCount: account.user.followingCount,
      }}
      activeSessionId={account.sessionId}
      deviceAccountId={account.deviceAccountId}
        variant={variant}

    />
  );
}
