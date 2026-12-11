"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  Bell,
  LoaderCircle,
  LogOut,
  Monitor,
  Smartphone,
  Trash2,
  User,
} from "lucide-react";

import {
  removeAccountFromDevice,
  removeLoggedOutAccountFromDevice,
  revokeAllOtherSessions,
  revokeSession,
  setLoginAlerts,
} from "./actions";

type DateValue = Date | string;

type ConnectedAccount = {
  id: string;
  username: string;
  fullName: string | null;
  slot: string;
  isActive: boolean;
  hasValidSession: boolean;
};

type SessionItem = {
  id: string;
  device: string | null;
  ip: string | null;
  location: string | null;
  expiresAt: DateValue;
  createdAt: DateValue;
  lastSeenAt: DateValue | null;
};

type LoginHistoryItem = {
  id: string;
  ip: string | null;
  location: string | null;
  device: string | null;
  createdAt: DateValue;
};

interface Props {
  locale: string;
  accounts: ConnectedAccount[];
  sessions: SessionItem[];
  loginHistory: LoginHistoryItem[];
  activeSessionId: string;
  initialLoginAlerts: boolean;
}

const DEFAULT_HISTORY_LIMIT = 5;

export default function SessionsClient({
  locale,
  accounts,
  sessions,
  loginHistory,
  activeSessionId,
  initialLoginAlerts,
}: Props) {
  const router = useRouter();
  const t = useTranslations("Settings.Sessions");
  const format = useFormatter();

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [loginAlerts, setLoginAlertsState] = useState(initialLoginAlerts);
  const [passwordAccountId, setPasswordAccountId] = useState<string | null>(null);
  const [removalPassword, setRemovalPassword] = useState("");

  useEffect(() => {
    setLoginAlertsState(initialLoginAlerts);
  }, [initialLoginAlerts]);

  const isBusy = busyKey !== null;
  const isSavingLoginAlerts = busyKey === "login-alerts";

  const hasOtherSessions = sessions.some(
    (session) => session.id !== activeSessionId,
  );

  const visibleLoginHistory = showAllHistory
    ? loginHistory
    : loginHistory.slice(0, DEFAULT_HISTORY_LIMIT);

  const hasHiddenLoginHistory =
    loginHistory.length > DEFAULT_HISTORY_LIMIT && !showAllHistory;

  function formatDate(value: DateValue): string {
    return format.dateTime(new Date(value), {
      dateStyle: "short",
      timeStyle: "short",
    });
  }

  async function runAction(
    key: string,
    action: () => Promise<{ success: boolean }>,
  ): Promise<void> {
    if (isBusy) {
      return;
    }

    setBusyKey(key);
    setError(null);

    try {
      await action();
      router.refresh();
    } catch {
      setError(t("errorMessage"));
    } finally {
      setBusyKey(null);
    }
  }

async function handleLoggedOutAccountRemoval(
  account: ConnectedAccount,
): Promise<void> {
  if (isBusy || !removalPassword) {
    return;
  }

  setBusyKey(`account:${account.id}`);
  setError(null);

  try {
    await removeLoggedOutAccountFromDevice(
      account.id,
      account.slot,
      removalPassword,
      locale,
    );

    setRemovalPassword("");
    setPasswordAccountId(null);

    router.refresh();
  } catch {
    setError(t("errorMessage"));
  } finally {
    setRemovalPassword("");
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

  return (
    <div
      aria-busy={isBusy}
      className="mx-auto max-w-3xl space-y-8 py-5 sm:py-8"
    >
      {error && (
        <p
          role="alert"
          aria-live="assertive"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </p>
      )}

      {/* بخش حساب‌های متصل */}
      <section aria-labelledby="connected-accounts-heading">
        <div className="mb-3">
          <h2
            id="connected-accounts-heading"
            className="text-base font-bold tracking-tight sm:text-lg"
          >
            {t("connectedAccounts")}
          </h2>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
          {accounts.length === 0 ? (
            <p className="px-4 py-5 text-sm leading-6 text-muted-foreground sm:px-5">
              {t("noConnectedAccounts")}
            </p>
          ) : (
            <div className="divide-y divide-border/70">
              {accounts.map((account) => {
                const accountBusy = busyKey === `account:${account.id}`;

                return (
                  <div
                    key={account.id}
                    className="flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
                        aria-hidden="true"
                      >
                        <User size={18} />
                      </div>

                      <div className="min-w-0">
                        <p className="truncate font-semibold leading-6">
                          {account.fullName || account.username}
                        </p>

                        <p className="truncate text-sm text-muted-foreground">
                          @{account.username}
                        </p>
                      </div>
                    </div>

                    <div className="flex w-full shrink-0 flex-col items-stretch gap-2 sm:w-auto sm:items-end">
  {account.isActive ? (
    <span className="self-end rounded-full bg-green-500/10 px-3 py-1.5 text-xs font-semibold text-green-600 dark:text-green-400">
      {t("active")}
    </span>
  ) : account.hasValidSession ? (
    <button
      type="button"
      title={t("removeAccount")}
      aria-label={t("removeAccount")}
      disabled={isBusy}
      onClick={() =>
        runAction(`account:${account.id}`, () =>
          removeAccountFromDevice(account.id, locale),
        )
      }
      className="inline-flex min-h-11 min-w-11 items-center justify-center self-end rounded-full text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-red-950/30"
    >
      {accountBusy ? (
        <LoaderCircle
          size={18}
          className="animate-spin"
          aria-hidden="true"
        />
      ) : (
        <LogOut size={18} aria-hidden="true" />
      )}
    </button>
  ) : passwordAccountId === account.id ? (
    <div className="flex w-full flex-col gap-2 sm:w-64">
      <input
        type="password"
        value={removalPassword}
        onChange={(event) => setRemovalPassword(event.target.value)}
        autoComplete="current-password"
        disabled={isBusy}
        placeholder={t("accountPassword")}
        aria-label={t("accountPassword")}
        className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
      />

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={isBusy || removalPassword.length === 0}
          onClick={() => handleLoggedOutAccountRemoval(account)}
          className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-3 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {accountBusy && (
            <LoaderCircle size={16} className="animate-spin" />
          )}
          {t("confirmRemoveAccount")}
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            setPasswordAccountId(null);
            setRemovalPassword("");
          }}
          className="min-h-10 rounded-xl border border-border px-3 text-sm transition-colors hover:bg-muted disabled:opacity-50"
        >
          {t("cancel")}
        </button>
      </div>
    </div>
  ) : (
    <button
      type="button"
      title={t("removeAccount")}
      aria-label={t("removeAccount")}
      disabled={isBusy}
      onClick={() => {
        setRemovalPassword("");
        setPasswordAccountId(account.id);
        setError(null);
      }}
      className="inline-flex min-h-11 min-w-11 items-center justify-center self-end rounded-full text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-red-950/30"
    >
      <LogOut size={18} aria-hidden="true" />
    </button>
  )}
</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* تنظیمات امنیتی */}
      <section aria-labelledby="security-settings-heading">
        <div className="mb-3">
          <h2
            id="security-settings-heading"
            className="text-base font-bold tracking-tight sm:text-lg"
          >
            {t("securitySettings")}
          </h2>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-start gap-3 sm:gap-4">
            <div
              className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
              aria-hidden="true"
            >
              <Bell size={20} />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3
                  id="login-alerts-label"
                  className="font-semibold leading-6"
                >
                  {t("loginAlerts")}
                </h3>

                <button
                  type="button"
                  role="switch"
                  aria-checked={loginAlerts}
                  aria-labelledby="login-alerts-label"
                  aria-describedby="login-alerts-description"
                  disabled={isBusy}
                  onClick={handleLoginAlertsChange}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
                    loginAlerts ? "bg-primary" : "bg-muted-foreground/40"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex size-5 items-center justify-center rounded-full bg-white shadow-sm transition-transform ${
                      loginAlerts
                        ? "translate-x-6 rtl:-translate-x-6"
                        : "translate-x-1 rtl:-translate-x-1"
                    }`}
                  >
                    {isSavingLoginAlerts && (
                      <LoaderCircle className="size-3 animate-spin text-primary" />
                    )}
                  </span>
                </button>
              </div>

              <p
                id="login-alerts-description"
                className="mt-1 text-sm leading-6 text-muted-foreground"
              >
                {t("loginAlertsDescription")}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* بخش سشن‌های فعال */}
      <section aria-labelledby="sessions-heading">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2
            id="sessions-heading"
            className="text-base font-bold tracking-tight sm:text-lg"
          >
            {t("title")}
          </h2>

          <button
            type="button"
            disabled={!hasOtherSessions || isBusy}
            onClick={() =>
              runAction("revoke-all", () => revokeAllOtherSessions(locale))
            }
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900/70 dark:hover:bg-red-950/30 sm:w-auto"
          >
            {busyKey === "revoke-all" && (
              <LoaderCircle
                size={16}
                className="animate-spin"
                aria-hidden="true"
              />
            )}

            <span>{t("terminateOtherSessions")}</span>
          </button>
        </div>

        {sessions.length === 0 ? (
          <p className="rounded-2xl border border-border/80 bg-card px-4 py-5 text-sm leading-6 text-muted-foreground shadow-sm sm:px-5">
            {t("noOtherSessions")}
          </p>
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              const sessionBusy = busyKey === `session:${session.id}`;
              const isPhone = /iphone|android|mobile/i.test(
                session.device ?? "",
              );

              return (
                <div
                  key={session.id}
                  className="flex flex-col gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-sm transition-colors hover:border-border hover:bg-muted/20 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-4">
                    <div
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground sm:size-12"
                      aria-hidden="true"
                    >
                      {isPhone ? (
                        <Smartphone size={21} />
                      ) : (
                        <Monitor size={21} />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="min-w-0 break-words font-semibold leading-6">
                          {session.device || t("unknownDevice")}
                        </p>

                        {isActive && (
                          <span className="rounded-full bg-green-500/10 px-2 py-0.5 text-[11px] font-semibold text-green-600 dark:text-green-400">
                            {t("currentSession")}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-muted-foreground">
                        <span className="break-all [overflow-wrap:anywhere]">
                          {session.ip || "IP..."}
                        </span>

                        {session.location ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="break-words">
                              {session.location}
                            </span>
                          </>
                        ) : null}

                        <span aria-hidden="true">·</span>

                        <span>
                          {t("lastSeen", {
                            time: formatDate(
                              session.lastSeenAt ?? session.createdAt,
                            ),
                          })}
                        </span>
                      </div>
                    </div>
                  </div>

                  {!isActive && (
                    <button
                      type="button"
                      title={t("terminateSession")}
                      aria-label={t("terminateSession")}
                      disabled={isBusy}
                      onClick={() =>
                        runAction(`session:${session.id}`, () =>
                          revokeSession(session.id, locale),
                        )
                      }
                      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center self-end rounded-full text-red-500 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-red-950/30 sm:self-auto"
                    >
                      {sessionBusy ? (
                        <LoaderCircle
                          size={19}
                          className="animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Trash2 size={19} aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* بخش تاریخچه ورود */}
      <section aria-labelledby="login-history-heading">
        <div className="mb-3">
          <h2
            id="login-history-heading"
            className="text-base font-bold tracking-tight sm:text-lg"
          >
            {t("loginHistory")}
          </h2>
        </div>

        {loginHistory.length === 0 ? (
          <p className="rounded-2xl border border-border/80 bg-card px-4 py-5 text-sm leading-6 text-muted-foreground shadow-sm sm:px-5">
            {t("noHistory")}
          </p>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
            <div
              id="login-history-list"
              className="divide-y divide-border/70"
            >
              {visibleLoginHistory.map((entry) => (
                <div key={entry.id} className="px-4 py-4 sm:px-5">
                  <p className="break-words font-semibold leading-6">
                    {entry.device || t("unknownDevice")}
                  </p>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-muted-foreground">
                    <span className="break-words">
                      {entry.location || "..."}
                    </span>

                    <span aria-hidden="true">·</span>

                    <span className="break-all [overflow-wrap:anywhere]">
                      {entry.ip || "IP..."}
                    </span>

                    <span aria-hidden="true">·</span>

                    <span>{formatDate(entry.createdAt)}</span>
                  </div>
                </div>
              ))}
            </div>

            {hasHiddenLoginHistory && (
              <div className="border-t border-border/70 px-4 py-2 sm:px-5">
                <button
                  type="button"
                  aria-expanded={showAllHistory}
                  aria-controls="login-history-list"
                  onClick={() => setShowAllHistory(true)}
                  className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-primary transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  {t("showAllHistory", {
                    count: loginHistory.length,
                  })}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
