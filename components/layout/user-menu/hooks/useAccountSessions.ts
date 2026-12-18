"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { SessionUser } from "../types";

export function useAccountSessions(activeSessionId: string | null) {
  const locale = useLocale();
  const t = useTranslations("userMenu");

  const [sessions, setSessions] = useState<SessionUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [switchingSessionId, setSwitchingSessionId] = useState<string | null>(
    null,
  );

  const requestRef = useRef<AbortController | null>(null);
  const switchingRef = useRef(false);

  const otherUsers = sessions.filter((s) => s.id !== activeSessionId);

  useEffect(() => {
    return () => requestRef.current?.abort();
  }, []);

  const abort = useCallback(() => {
    requestRef.current?.abort();
    setLoading(false);
  }, []);

  const clear = useCallback(() => setSessions([]), []);

  const fetchSessions = useCallback(async () => {
    requestRef.current?.abort();

    const controller = new AbortController();
    requestRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/sessions", {
        cache: "no-store",
        signal: controller.signal,
      });

      if (!res.ok) throw new Error(t("loadError"));

      const data = await res.json();
      if (controller.signal.aborted) return;

      const received: SessionUser[] = Array.isArray(data.sessions)
        ? data.sessions
        : [];

      // هر Slot فقط یک اکانت داشته باشد.
      setSessions(
        Array.from(new Map(received.map((s) => [s.slot, s])).values()),
      );
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error("Failed to load account sessions:", err);
      setError(t("loadError"));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [t]);

  const switchAccount = useCallback(
    async (sessionId: string, onSuccess?: () => void) => {
      // State updates are asynchronous; the ref prevents rapid or concurrent calls.
      if (switchingRef.current) return;

      const target = sessions.find((s) => s.id === sessionId);

      if (!target?.slot) {
        setError(t("accountSlotMissing"));
        return;
      }

      switchingRef.current = true;
      setSwitchingSessionId(sessionId);
      setError(null);

      try {
        const res = await fetch("/api/auth/switch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ slot: target.slot }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok || !data.deviceAccountId) {
          throw new Error(t("switchError"));
        }

        onSuccess?.();

        window.location.assign(
          `/${locale}/a/${data.deviceAccountId}/profile/${target.username}`,
        );
      } catch (err) {
        console.error("Account switch failed:", err);
        setError(t("switchError"));
        setSwitchingSessionId(null);
        switchingRef.current = false;
      }
    },
    [sessions, locale, t],
  );

  return {
    sessions,
    otherUsers,
    loading,
    error,
    switchingSessionId,
    fetchSessions,
    abort,
    clear,
    switchAccount,
  };
}
