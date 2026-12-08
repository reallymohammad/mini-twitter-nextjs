
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { SafeUser } from "@/lib/toSafeUser";

type CurrentUserStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "unavailable";

type CurrentAccount = {
  user: SafeUser;
  sessionId: string;
  deviceAccountId: string;
  slot: string;
};

type AuthMeResponse = {
  user?: SafeUser | null;
  sessionId?: string | null;
  deviceAccountId?: string | null;
  slot?: string | null;
};

type CurrentUserContextValue = {
  status: CurrentUserStatus;
  account: CurrentAccount | null;
  user: SafeUser | null;
  sessionId: string | null;
  deviceAccountId: string | null;
  slot: string | null;
  refresh: () => Promise<void>;
};

const MISSING_PROVIDER = Symbol("MissingCurrentUserProvider");

const CurrentUserContext = createContext<
  CurrentUserContextValue | typeof MISSING_PROVIDER
>(MISSING_PROVIDER);

export function CurrentUserProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [status, setStatus] = useState<CurrentUserStatus>("loading");
  const [account, setAccount] = useState<CurrentAccount | null>(null);

  const requestRef = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    requestRef.current?.abort();

    const controller = new AbortController();
    requestRef.current = controller;

    setStatus("loading");

    try {
      const response = await fetch("/api/auth/me", {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      if (response.status === 401) {
        setAccount(null);
        setStatus("unauthenticated");
        return;
      }

      if (!response.ok) {
        console.error(
          "Failed to load current user:",
          response.status,
        );
        setAccount(null);
        setStatus("unavailable");
        return;
      }

      const data: AuthMeResponse = await response.json();

      if (controller.signal.aborted) return;

      if (
        !data.user ||
        !data.sessionId ||
        !data.deviceAccountId ||
        !data.slot
      ) {
        setAccount(null);
        setStatus(data.user ? "unavailable" : "unauthenticated");
        return;
      }

      setAccount({
        user: data.user,
        sessionId: data.sessionId,
        deviceAccountId: data.deviceAccountId,
        slot: data.slot,
      });

      setStatus("authenticated");
    } catch (error) {
      if (controller.signal.aborted) return;

      console.error("Failed to load current user:", error);
      setAccount(null);
      setStatus("unavailable");
    }
  }, []);

  useEffect(() => {
    void refresh();

    return () => {
      requestRef.current?.abort();
    };
  }, [refresh]);

  const value: CurrentUserContextValue = {
    status,
    account,
    user: account?.user ?? null,
    sessionId: account?.sessionId ?? null,
    deviceAccountId: account?.deviceAccountId ?? null,
    slot: account?.slot ?? null,
    refresh,
  };

  return (
    <CurrentUserContext.Provider value={value}>
      {children}
    </CurrentUserContext.Provider>
  );
}

export function useCurrentUserContext(): CurrentUserContextValue {
  const context = useContext(CurrentUserContext);

  if (context === MISSING_PROVIDER) {
    throw new Error(
      "useCurrentUserContext must be used within CurrentUserProvider",
    );
  }

  return context;
}

export function useCurrentUser(): SafeUser | null | undefined {
  const context = useCurrentUserContext();

  if (context.status === "loading") return undefined;
  if (context.status !== "authenticated") return null;

  return context.user;
}
