"use client";

import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

export function useSignout(
  activeSessionId: string | null,
  onSignedOut: () => void,
) {
  const locale = useLocale();
  const t = useTranslations("userMenu");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openDialog = useCallback(() => {
    setError(null);
    setDialogOpen(true);
  }, []);

  const cancel = useCallback(() => {
    if (loading) return;
    setDialogOpen(false);
    setError(null);
  }, [loading]);

  const confirm = useCallback(async () => {
    if (loading) return;

    if (!activeSessionId) {
      setError(t("logoutSessionMissing"));
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/signout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: activeSessionId }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) throw new Error(t("logoutError"));

      onSignedOut();
      setDialogOpen(false);

      if (data.switched && data.deviceAccountId) {
        window.location.assign(`/${locale}/a/${data.deviceAccountId}`);
        return;
      }

      window.location.assign(`/${locale}/login`);
    } catch (err) {
      console.error("Signout failed:", err);
      setError(err instanceof Error ? err.message : t("logoutError"));
    } finally {
      setLoading(false);
    }
  }, [loading, activeSessionId, onSignedOut, locale, t]);

  return { dialogOpen, loading, error, openDialog, cancel, confirm };
}
