
"use client";

import { Bell, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";

interface Props {
  loginAlerts: boolean;
  isBusy: boolean;
  isSaving: boolean;
  onChange: () => Promise<void>;
}

export default function SecuritySettingsSection({
  loginAlerts,
  isBusy,
  isSaving,
  onChange,
}: Props) {
  const t = useTranslations("Settings.Sessions");

  return (
    <section aria-labelledby="security-settings-heading">
      <div className="mb-3">
        <h2
          id="security-settings-heading"
          className="text-base font-bold tracking-tight sm:text-lg"
        >
          {t("securitySettings")}
        </h2>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        <div className="flex items-center gap-3 px-4 py-4 sm:px-5">
          <div
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
            aria-hidden="true"
          >
            <Bell size={18} />
          </div>

          <div className="min-w-0 flex-1">
            <h3
              id="login-alerts-label"
              className="font-semibold leading-6"
            >
              {t("loginAlerts")}
            </h3>

            <p
              id="login-alerts-description"
              className="mt-1 text-sm leading-6 text-muted-foreground"
            >
              {t("loginAlertsDescription")}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={loginAlerts}
            aria-labelledby="login-alerts-label"
            aria-describedby="login-alerts-description"
            disabled={isBusy}
            onClick={onChange}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
              loginAlerts ? "bg-primary" : "bg-muted"
            }`}
          >
            <span
              className={`inline-flex size-5 items-center justify-center rounded-full bg-white shadow-sm transition-transform ${
                loginAlerts ? "translate-x-6" : "translate-x-1"
              }`}
            >
              {isSaving ? (
                <LoaderCircle
                  size={12}
                  className="animate-spin text-primary"
                  aria-hidden="true"
                />
              ) : null}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
