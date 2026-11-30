"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { SafeUser } from "@/lib/toSafeUser";

const MISSING_PROVIDER = Symbol("MissingCurrentUserProvider");

const CurrentUserContext = createContext<
  SafeUser | null | undefined | typeof MISSING_PROVIDER
>(MISSING_PROVIDER);

export function CurrentUserProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [user, setUser] = useState<SafeUser | null | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();

    async function loadUser() {
      try {
        const response = await fetch("/api/auth/me", {
          cache: "no-store",
          signal: controller.signal,
        });

        if (response.status === 401) {
          setUser(null);
          return;
        }

        if (!response.ok) {
          throw new Error(`Failed to load current user: ${response.status}`);
        }

        const data: { user?: SafeUser | null } = await response.json();
        setUser(data.user ?? null);
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("Failed to load current user:", error);
        setUser(null);
      }
    }

    void loadUser();

    return () => controller.abort();
  }, []);

  return (
    <CurrentUserContext.Provider value={user}>
      {children}
    </CurrentUserContext.Provider>
  );
}

export function useCurrentUser() {
  const context = useContext(CurrentUserContext);

  if (context === MISSING_PROVIDER) {
    throw new Error("useCurrentUser must be used within CurrentUserProvider");
  }

  return context;
}
