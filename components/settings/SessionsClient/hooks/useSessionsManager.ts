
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
  SessionsClientProps,
} from "../types";

export function useSessionsManager({
  locale,
  accounts,
  initialLoginAlerts,
}: Pick<
  SessionsClientProps,
  "locale" | "accounts" | "initialLoginAlerts"
>) {
  const router = useRouter();
  const t = useTranslations("Settings.Sessions");

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [loginAlerts, setLoginAlertsState] =
    useState(initialLoginAlerts);

  const [pendingRevoke, setPendingRevoke] =
    useState<PendingRevokeAction>(null);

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

  const [isRemovingAccount, startRemovingAccount] =
    useTransition();

  useEffect(() => {
    setLoginAlertsState(initialLoginAlerts);
  }, [initialLoginAlerts]);

  const isBusy = busyKey !== null;
  const isSavingLoginAlerts = busyKey === "login-alerts";

  async function handleRemoveAccount(
    accountId: string,
  ): Promise<void> {
    if (isBusy || isRemovingAccount) {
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
      if (pendingRevoke.type === "single") {
        await revokeSession(
          pendingRevoke.sessionId,
          password,
          locale,
        );
      } else {
        await revokeAllOtherSessions(password, locale);
      }

      setPendingRevoke(null);
      router.refresh();
    } catch {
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
    isRemovingAccount,
    pendingRevoke,

    handleRemoveAccount,
    openRevokeConfirmation,
    closeRevokeConfirmation,
    handleConfirmRevocation,
    handleLoginAlertsChange,
  };
}
