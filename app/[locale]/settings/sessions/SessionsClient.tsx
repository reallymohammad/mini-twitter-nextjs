"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  LoaderCircle,
  LogOut,
  Monitor,
  Smartphone,
  Trash2,
  User,
} from "lucide-react";

import {
  removeAccountFromDevice,
  revokeAllOtherSessions,
  revokeSession,
} from "./actions";

type DateValue = Date | string;

type ConnectedAccount = {
  id: string;
  username: string;
  fullName: string | null;
  isActive: boolean;
};

type SessionItem = {
  id: string;
  device: string | null;
  ip: string | null;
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
}

export default function SessionsClient({
  locale,
  accounts,
  sessions,
  loginHistory,
  activeSessionId,
}: Props) {
  const router = useRouter();
  const t = useTranslations("Settings.Sessions");
  const format = useFormatter();

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isBusy = busyKey !== null;
  const hasOtherSessions = sessions.some(
    (session) => session.id !== activeSessionId,
  );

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

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-0 py-6">
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </p>
      )}

      <section>
        <h2 className="mb-4 text-lg font-bold">
          {t("connectedAccounts")}
        </h2>

        <div className="divide-y rounded-lg border">
          {accounts.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">
              {t("noConnectedAccounts")}
            </p>
          ) : (
            accounts.map((account) => {
              const accountBusy =
                busyKey === `account:${account.id}`;

              return (
                <div
                  key={account.id}
                  className="flex items-center justify-between gap-3 p-4 transition-colors hover:bg-muted/50"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10">
                      <User size={16} aria-hidden="true" />
                    </div>

                    <div className="min-w-0">
                      <p className="truncate font-semibold">
                        {account.fullName || account.username}
                      </p>

                      <p className="truncate text-xs text-muted-foreground">
                        @{account.username}
                      </p>
                    </div>
                  </div>

                  {account.isActive ? (
                    <span className="shrink-0 rounded bg-green-500/10 px-2 py-1 text-[10px] font-bold text-green-600">
                      {t("active")}
                    </span>
                  ) : (
                    <button
                      type="button"
                      title={t("removeAccount")}
                      aria-label={t("removeAccount")}
                      disabled={isBusy}
                      onClick={() =>
                        runAction(`account:${account.id}`, () =>
                          removeAccountFromDevice(
                            account.id,
                            locale,
                          ),
                        )
                      }
                      className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-red-950/30"
                    >
                      {accountBusy ? (
                        <LoaderCircle
                          size={17}
                          className="animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <LogOut size={17} aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{t("title")}</h2>

          <button
            type="button"
            disabled={
              !hasOtherSessions ||
              isBusy
            }
            onClick={() =>
              runAction("revoke-all", () =>
                revokeAllOtherSessions(locale),
              )
            }
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-red-950/30"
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
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">
            {t("noOtherSessions")}
          </p>
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              const sessionBusy =
                busyKey === `session:${session.id}`;
              const isPhone = /iphone|android|mobile/i.test(
                session.device ?? "",
              );

              return (
                <div
                  key={session.id}
                  className="flex items-center justify-between gap-4 rounded-lg border p-4"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="shrink-0 rounded-lg bg-muted p-3">
                      {isPhone ? (
                        <Smartphone
                          size={20}
                          aria-hidden="true"
                        />
                      ) : (
                        <Monitor
                          size={20}
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {session.device || t("unknownDevice")}

                        {isActive && (
                          <span className="ms-2 text-xs text-green-600">
                            ({t("currentSession")})
                          </span>
                        )}
                      </p>

                      <p className="break-words text-xs text-muted-foreground">
                        {session.ip || "IP..."}{" "}
                        <span aria-hidden="true">·</span>{" "}
                        {t("lastSeen", {
                          time: formatDate(
                            session.lastSeenAt ??
                              session.createdAt,
                          ),
                        })}
                      </p>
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
                      className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-red-500 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-red-950/30"
                    >
                      {sessionBusy ? (
                        <LoaderCircle
                          size={18}
                          className="animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Trash2 size={18} aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-4 text-lg font-bold">
          {t("loginHistory")}
        </h2>

        {loginHistory.length === 0 ? (
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">
            {t("noHistory")}
          </p>
        ) : (
          <div className="space-y-3">
            {loginHistory.map((entry) => (
              <div
                key={entry.id}
                className="rounded-lg border p-4"
              >
                <p className="font-medium">
                  {entry.device || t("unknownDevice")}
                </p>

                <p className="break-words text-xs text-muted-foreground">
                  {entry.location || "..."}{" "}
                  <span aria-hidden="true">·</span>{" "}
                  {entry.ip || "IP..."}{" "}
                  <span aria-hidden="true">·</span>{" "}
                  {formatDate(entry.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
