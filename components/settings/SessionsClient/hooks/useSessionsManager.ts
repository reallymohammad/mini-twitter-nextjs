
"use client";

import {
  useEffect,
  useOptimistic,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import {
  removeAccountFromDevice,
  revokeAllOtherSessions,
  revokeSession,
  setLoginAlerts,
} from "../actions";

import type {
  ConnectedAccount,
  PendingRevokeAction,
  SessionItem,
  SessionsClientProps,
} from "../types";

type OptimisticSessionAction =
  | {
      type: "single";
      sessionId: string;
    }
  | {
      type: "all";
    };

export function useSessionsManager({
  locale,
  accounts,
  sessions,
  activeSessionId,
  initialLoginAlerts,
}: Pick<
  SessionsClientProps,
  | "locale"
  | "accounts"
  | "sessions"
  | "activeSessionId"
  | "initialLoginAlerts"
>) {
  const router = useRouter();
  const t = useTranslations("Settings.Sessions");

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [loginAlerts, setLoginAlertsState] =
    useState(initialLoginAlerts);

  const [pendingRevoke, setPendingRevoke] =
    useState<PendingRevokeAction>(null);

  // Optimistic UI برای حساب‌های متصل
  const [optimisticAccounts, removeOptimistically] =
    useOptimistic(
      accounts,
      (
        currentAccounts: ConnectedAccount[],
        accountId: string,
      ) =>
        currentAccounts.filter(
          (account) => account.id !== accountId,
        ),
    );

  // Optimistic UI برای سشن‌ها
  const [optimisticSessions, removeSessionOptimistically] =
    useOptimistic(
      sessions,
      (
        currentSessions: SessionItem[],
        action: OptimisticSessionAction,
      ) => {
        if (action.type === "single") {
          return currentSessions.filter(
            (session) => session.id !== action.sessionId,
          );
        }

        // در حذف همه سشن‌ها، سشن دستگاه فعلی باقی می‌ماند.
        return currentSessions.filter(
          (session) => session.id === activeSessionId,
        );
      },
    );

  const [isRemovingAccount, startRemovingAccount] =
    useTransition();

  const [isRemovingSession, startRemovingSession] =
    useTransition();

  useEffect(() => {
    setLoginAlertsState(initialLoginAlerts);
  }, [initialLoginAlerts]);

  const isBusy =
    busyKey !== null ||
    isRemovingAccount ||
    isRemovingSession;

  const isSavingLoginAlerts = busyKey === "login-alerts";

  async function handleRemoveAccount(
    accountId: string,
  ): Promise<void> {
    if (isBusy) {
      return;
    }

    setBusyKey(`account:${accountId}`);
    setError(null);

    startRemovingAccount(async () => {
      removeOptimistically(accountId);

      try {
        await removeAccountFromDevice(accountId, locale);
        router.refresh();
      } catch {
        setError(t("errorMessage"));
      } finally {
        setBusyKey(null);
      }
    });
  }

  function openRevokeConfirmation(
    action: Exclude<PendingRevokeAction, null>,
  ): void {
    if (isBusy) {
      return;
    }

    setError(null);
    setPendingRevoke(action);
  }

  function closeRevokeConfirmation(): void {
    if (isBusy) {
      return;
    }

    setPendingRevoke(null);
    setError(null);
  }

  async function handleConfirmRevocation(
    password: string,
  ): Promise<void> {
    if (isBusy || !pendingRevoke) {
      return;
    }

    setBusyKey("revoke-confirmation");
    setError(null);

    try {
      // ابتدا سرور رمز را بررسی و عملیات حذف را انجام می‌دهد.
      if (pendingRevoke.type === "single") {
        await revokeSession(
          pendingRevoke.sessionId,
          password,
          locale,
        );
      } else {
        await revokeAllOtherSessions(password, locale);
      }

      // فقط پس از موفقیت سرور، UI را Optimistic به‌روزرسانی می‌کنیم.
      const confirmedAction: OptimisticSessionAction =
        pendingRevoke.type === "single"
          ? {
              type: "single",
              sessionId: pendingRevoke.sessionId,
            }
          : {
              type: "all",
            };

      startRemovingSession(() => {
        removeSessionOptimistically(confirmedAction);
      });

      setPendingRevoke(null);

      // دریافت اطلاعات به‌روز از سرور
      router.refresh();
    } catch {
      // در صورت خطا، هیچ تغییر Optimistic اعمال نشده است.
      setError(t("errorMessage"));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleLoginAlertsChange(): Promise<void> {
    if (isBusy) {
      return;
    }

    const nextValue = !loginAlerts;

    setBusyKey("login-alerts");
    setError(null);

    try {
      await setLoginAlerts(nextValue, locale);
      setLoginAlertsState(nextValue);
      router.refresh();
    } catch {
      setError(t("errorMessage"));
    } finally {
      setBusyKey(null);
    }
  }

  return {
    busyKey,
    error,
    isBusy,
    isSavingLoginAlerts,
    loginAlerts,
    optimisticAccounts,
    optimisticSessions,
    isRemovingAccount,
    pendingRevoke,

    handleRemoveAccount,
    openRevokeConfirmation,
    closeRevokeConfirmation,
    handleConfirmRevocation,
    handleLoginAlertsChange,
  };
}
