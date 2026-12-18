"use client";

import { useCallback, useEffect, useState } from "react";
import type { InitialUser, TriggerUser } from "../types";
import { useAccountSessions } from "./useAccountSessions";
import { useSignout } from "./useSignout";

function toTriggerUser(user: InitialUser): TriggerUser {
  return {
    username: user.username,
    fullName: user.fullName,
    avatarUrl: user.avatarUrl ?? null,
    followersCount: user.followersCount,
    followingCount: user.followingCount,
  };
}

interface Options {
  initialUser: InitialUser;
  activeSessionId: string | null;
  /** Called after a successful signout (close the menu from the variant). */
  onSignedOut: () => void;
}

/**
 * Logic shared by the desktop and mobile variants:
 * trigger user, account sessions, switching and signout.
 * UI-only state (open, animation, positioning) stays in the variants.
 */
export function useUserMenuController({
  initialUser,
  activeSessionId,
  onSignedOut,
}: Options) {
  const [triggerUser, setTriggerUser] = useState(() =>
    toTriggerUser(initialUser),
  );

  useEffect(() => {
    setTriggerUser(toTriggerUser(initialUser));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    initialUser.username,
    initialUser.fullName,
    initialUser.avatarUrl,
    initialUser.followersCount,
    initialUser.followingCount,
  ]);

  const accounts = useAccountSessions(activeSessionId);

  const handleSignedOut = useCallback(() => {
    onSignedOut();
    accounts.clear();
  }, [onSignedOut, accounts.clear]); // eslint-disable-line react-hooks/exhaustive-deps

  const signout = useSignout(activeSessionId, handleSignedOut);

  const isBusy = accounts.switchingSessionId !== null || signout.loading;

  return { triggerUser, accounts, signout, isBusy };
}
