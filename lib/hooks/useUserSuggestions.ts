//lib\hooks\useUserSuggestions.ts
"use client";

import { useEffect, useState } from "react";

export interface SuggestedUser {
  id: string;
  username: string;
  fullName: string | null;
  avatarUrl: string | null;
}

export function useUserSuggestions(
  query: string,
  accountId?: string,
) {
  const [users, setUsers] = useState<SuggestedUser[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    const controller = new AbortController();

    setUsers([]);

    if (!trimmed) {
      setLoading(false);
      return () => controller.abort();
    }

    setLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/search/suggestions?q=${encodeURIComponent(trimmed)}${
  accountId ? `&accountId=${encodeURIComponent(accountId)}` : ""
}`,
          { signal: controller.signal },
        );

        if (!response.ok) {
          throw new Error(`Suggestions request failed: ${response.status}`);
        }

        const data: unknown = await response.json();

        const result =
          data !== null &&
          typeof data === "object" &&
          "users" in data &&
          Array.isArray(data.users)
            ? (data.users as SuggestedUser[])
            : [];

        if (!controller.signal.aborted) {
          setUsers(result);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("Failed to load user suggestions:", error);
        setUsers([]);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, accountId]);

  return { users, loading };
}
