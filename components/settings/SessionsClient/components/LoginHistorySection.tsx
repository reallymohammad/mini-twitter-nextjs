
"use client";

import { Monitor, Smartphone } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";

import { DEFAULT_HISTORY_LIMIT } from "../constants";
import type { LoginHistoryItem } from "../types";

interface Props {
  loginHistory: LoginHistoryItem[];
  formatDate: (value: Date | string) => string;
}

export default function LoginHistorySection({
  loginHistory,
  formatDate,
}: Props) {
  const t = useTranslations("Settings.Sessions");

  const [showAllHistory, setShowAllHistory] = useState(false);

  const visibleLoginHistory = showAllHistory
    ? loginHistory
    : loginHistory.slice(0, DEFAULT_HISTORY_LIMIT);

  const hasHiddenLoginHistory =
    loginHistory.length > DEFAULT_HISTORY_LIMIT &&
    !showAllHistory;

  return (
    <section aria-labelledby="login-history-heading">
      <div className="mb-3">
        <h2
          id="login-history-heading"
          className="text-base font-bold tracking-tight sm:text-lg"
        >
          {t("loginHistory")}
        </h2>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        {loginHistory.length === 0 ? (
          <p className="px-4 py-5 text-sm leading-6 text-muted-foreground sm:px-5">
            {t("noHistory")}
          </p>
        ) : (
          <>
            <div className="divide-y divide-border/70">
              {visibleLoginHistory.map((item) => {
                const isMobile =
                  /mobile|android|iphone|ipad/i.test(
                    item.device ?? "",
                  );

                const DeviceIcon = isMobile
                  ? Smartphone
                  : Monitor;

                return (
                  <div
                    key={item.id}
                    className="flex items-start gap-3 px-4 py-4 sm:px-5"
                  >
                    <div
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
                      aria-hidden="true"
                    >
                      <DeviceIcon size={17} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-6">
                        {item.device || t("unknownDevice")}
                      </p>

                      <div className="mt-1 space-y-1 text-sm leading-5 text-muted-foreground">
                        {item.ip && (
                          <p dir="ltr" className="text-left">
                            {item.ip}
                          </p>
                        )}

                        {item.location && (
                          <p>{item.location}</p>
                        )}

                        <p>{formatDate(item.createdAt)}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {hasHiddenLoginHistory && (
              <div className="border-t border-border/70 px-4 py-3 text-center sm:px-5">
                <button
                  type="button"
                  onClick={() => setShowAllHistory(true)}
                  className="min-h-10 rounded-full px-4 text-sm font-semibold text-primary transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  {t("showAllHistory", {
                    count: loginHistory.length,
                  })}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
