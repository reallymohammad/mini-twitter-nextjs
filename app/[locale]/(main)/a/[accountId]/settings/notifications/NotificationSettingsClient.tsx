"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  AtSign,
  Bell,
  Heart,
  Loader2,
  Mail,
  MessageCircle,
  Quote,
  Repeat2,
  UserPlus,
} from "lucide-react";

type NotificationFilterLevel =
  | "EVERYONE"
  | "FOLLOWING"
  | "VERIFIED"
  | "NONE";

type SettingKey =
  | "notifyLikesFilter"
  | "notifyRepliesFilter"
  | "notifyFollowsFilter"
  | "notifyMentionsFilter"
  | "notifyMessagesFilter"
  | "notifyRepostsFilter"
  | "notifyQuotesFilter";

type NotificationSettings = Record<SettingKey, NotificationFilterLevel>;

type SettingsResponse = {
  settings: NotificationSettings;
};

const filterOptions: ReadonlyArray<{
  value: NotificationFilterLevel;
  label: string;
}> = [
  { value: "EVERYONE", label: "filters.everyone" },
  { value: "FOLLOWING", label: "filters.following" },
  { value: "VERIFIED", label: "filters.verified" },
  { value: "NONE", label: "filters.none" },
];
const items = [
  {
    key: "notifyLikesFilter",
    title: "likes.title",
    description: "likes.description",
    icon: Heart,
  },
  {
    key: "notifyRepliesFilter",
    title: "replies.title",
    description: "replies.description",
    icon: MessageCircle,
  },
  {
    key: "notifyFollowsFilter",
    title: "follows.title",
    description: "follows.description",
    icon: UserPlus,
  },
  {
    key: "notifyMentionsFilter",
    title: "mentions.title",
    description: "mentions.description",
    icon: AtSign,
  },
  {
    key: "notifyMessagesFilter",
    title: "messages.title",
    description: "messages.description",
    icon: Mail,
  },
  {
    key: "notifyRepostsFilter",
    title: "reposts.title",
    description: "reposts.description",
    icon: Repeat2,
  },
  {
    key: "notifyQuotesFilter",
    title: "quotes.title",
    description: "quotes.description",
    icon: Quote,
  },
] as const satisfies ReadonlyArray<{
  key: SettingKey;
  title: string;
  description: string;
  icon: typeof Heart;
}>;
interface NotificationSettingsClientProps {
  accountId: string;
}
export default function NotificationSettingsPage({ accountId }: NotificationSettingsClientProps) {
  const locale = useLocale();
  const t = useTranslations("notificationSettings");
  const tSettings = useTranslations("Settings");

  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<SettingKey | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadSettings() {
      setLoading(true);
      setLoadError(false);

      try {
        const response = await fetch("/api/user/notifications", {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("Failed to load notification settings");
        }

        const data = (await response.json()) as SettingsResponse;

        if (!controller.signal.aborted) {
          setSettings(data.settings);
        }
      } catch {
        if (!controller.signal.aborted) {
          setLoadError(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadSettings();

    return () => controller.abort();
  }, [reloadCount]);

  async function updateSetting(
    key: SettingKey,
    value: NotificationFilterLevel,
  ) {
    if (pendingKey !== null) return;

    setPendingKey(key);
    setSaveError(null);

    try {
      const response = await fetch("/api/user/notifications", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ key, value }),
      });

      if (!response.ok) {
        setSaveError(
          response.status === 401 ? t("sessionExpired") : t("saveError"),
        );
        return;
      }

      const data = (await response.json()) as SettingsResponse;
      setSettings(data.settings);
    } catch {
      setSaveError(t("saveError"));
    } finally {
      setPendingKey(null);
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <div className="mb-8">
        <Link
          href={`/${locale}/a/${accountId}/settings`}
          aria-label={tSettings("back")}
          className="mb-4 inline-flex size-10 items-center justify-center rounded-full border border-border transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
        >
          <ArrowLeft
            className="size-5 rtl:rotate-180"
            aria-hidden="true"
          />
        </Link>

        <div className="mb-3 flex items-center gap-3">
          <Bell className="size-6" aria-hidden="true" />
          <h1 className="text-2xl font-bold">{t("title")}</h1>
        </div>

        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>

      {saveError && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400"
        >
          {saveError}
        </div>
      )}

      {loading ? (
        <div
          role="status"
          className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"
        >
          <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          {t("loading")}
        </div>
      ) : loadError || !settings ? (
        <div role="alert" className="rounded-2xl border p-6 text-center">
          <p className="mb-4 text-sm text-muted-foreground">{t("loadError")}</p>

          <button
            type="button"
            onClick={() => setReloadCount((count) => count + 1)}
            className="rounded-lg border px-4 py-2 text-sm font-medium transition-colors hover:bg-muted"
          >
            {t("retry")}
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border">
          {items.map((item) => {
            const Icon = item.icon;
            const currentValue = settings[item.key];
            const pending = pendingKey === item.key;

            return (
              <div
                key={item.key}
                className="flex items-center gap-4 border-b p-4 last:border-b-0 sm:p-5"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                  <Icon className="size-5" aria-hidden="true" />
                </div>

                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-semibold">{t(item.title)}</h2>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground sm:text-sm">
                    {t(item.description)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {pending && (
                    <Loader2
                      className="size-4 animate-spin text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}

                  <select
                    aria-label={t(item.title)}
                    value={currentValue}
                    disabled={pendingKey !== null}
                    onChange={(event) =>
                      void updateSetting(
                        item.key,
                        event.target.value as NotificationFilterLevel,
                      )
                    }
                    className="min-w-[170px] rounded-lg border bg-background px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {filterOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {t(option.label)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-5 text-xs leading-5 text-muted-foreground">
        {t("existingNotifications")}
      </p>
    </main>
  );
}
