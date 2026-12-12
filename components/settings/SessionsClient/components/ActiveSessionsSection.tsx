
"use client";

import {
  LoaderCircle,
  Monitor,
  Smartphone,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";

import type { SessionItem } from "../types";

interface Props {
  sessions: SessionItem[];
  activeSessionId: string;
  isBusy: boolean;
  onRevokeSession: (sessionId: string) => void;
  onRevokeAll: () => void;
  formatDate: (value: Date | string) => string;
}

export default function ActiveSessionsSection({
  sessions,
  activeSessionId,
  isBusy,
  onRevokeSession,
  onRevokeAll,
  formatDate,
}: Props) {
  const t = useTranslations("Settings.Sessions");

  const hasOtherSessions = sessions.some(
    (session) => session.id !== activeSessionId,
  );

  return (
    <section aria-labelledby="active-sessions-heading">
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2
          id="active-sessions-heading"
          className="text-base font-bold tracking-tight sm:text-lg"
        >
          {t("activeSessions")}
        </h2>

        {hasOtherSessions && (
          <button
            type="button"
            disabled={isBusy}
            onClick={onRevokeAll}
            className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-full border border-border px-4 text-sm font-semibold text-muted-foreground transition-colors hover:border-red-500/40 hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-red-950/30 sm:self-auto"
          >
            <Trash2 size={15} aria-hidden="true" />
            {t("revokeAllOtherSessions")}
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        {sessions.length === 0 ? (
          <p className="px-4 py-5 text-sm leading-6 text-muted-foreground sm:px-5">
            {t("noActiveSessions")}
          </p>
        ) : (
          <div className="divide-y divide-border/70">
            {sessions.map((session) => {
              const isCurrent =
                session.id === activeSessionId;

              const isMobile =
                /mobile|android|iphone|ipad/i.test(
                  session.device ?? "",
                );

              const DeviceIcon = isMobile
                ? Smartphone
                : Monitor;

              return (
                <div
                  key={session.id}
                  className="flex flex-col gap-3 px-4 py-4 sm:px-5"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
                      aria-hidden="true"
                    >
                      <DeviceIcon size={19} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold leading-6">
                          {session.device || t("unknownDevice")}
                        </p>

                        {isCurrent && (
                          <span className="rounded-full bg-green-500/10 px-2.5 py-1 text-xs font-semibold text-green-600 dark:text-green-400">
                            {t("currentSession")}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 space-y-1 text-sm leading-5 text-muted-foreground">
                        {session.ip && (
                          <p>
                            {t("ipAddress")}: {session.ip}
                          </p>
                        )}

                        {session.location && (
                          <p>{session.location}</p>
                        )}

                        <p>
                          {t("lastSeen")}:{" "}
                          {formatDate(
                            session.lastSeenAt ??
                              session.createdAt,
                          )}
                        </p>
                      </div>
                    </div>

                    {!isCurrent && (
                      <button
                        type="button"
                        title={t("revokeSession")}
                        aria-label={t("revokeSession")}
                        disabled={isBusy}
                        onClick={() =>
                          onRevokeSession(session.id)
                        }
                        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2
                          size={17}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1 pl-14 text-xs text-muted-foreground">
                    <span>
                      {t("createdAt")}:{" "}
                      {formatDate(session.createdAt)}
                    </span>

                    <span>
                      {t("expiresAt")}:{" "}
                      {formatDate(session.expiresAt)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
