import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  Languages,
  MessageCircle,
  MonitorSmartphone,
  Shield,
  UserRound,
} from "lucide-react";

import { getCurrentUser } from "@/lib/session";
import { notFound, redirect } from "next/navigation";
import { getCurrentAccountContext } from "@/lib/session";
interface Props {
  params: Promise<{
    username: string;
    locale: string;
    accountId: string;
  }>;
}

export default async function SettingsPage({ params }: Props) {
  const { locale, accountId,username } = await params;
  const context = await getCurrentAccountContext();

  if (!context) {
    redirect(`/${locale}/login`);
  }

  if (context.deviceAccountId !== accountId) {
    notFound();
  }

  const t = await getTranslations("Settings");

  const settingsHref = `/${locale}/a/${accountId}/settings`;
const editProfileHref = `${settingsHref}/profile`;
const languageHref = `${settingsHref}/language`;
const privacyHref = `${settingsHref}/privacy`;
const messagesHref = `${settingsHref}/messages`;
const notificationsHref = `${settingsHref}/notifications`;
const sessionsHref = `${settingsHref}/sessions`;
const homeHref = `/${locale}/a/${accountId}/profile/${username}`;

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-xl px-4 py-8">
        <header className="mb-6">
          <Link
            href={homeHref}
            aria-label={t("back")}
            className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-full border border-border transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
          >
            <ArrowLeft
              className="h-5 w-5 rtl:rotate-180"
              aria-hidden="true"
            />
          </Link>

          <h1 className="text-lg font-bold">{t("title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("description")}
          </p>
        </header>

        <div className="space-y-3">
          {/* Edit Profile */}
          <Link
            href={editProfileHref}
            className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-4 transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-background">
              <UserRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{t("editProfile")}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{t("editProfileDescription")}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
          </Link>

          {/* Language */}
          <Link
            href={languageHref}
            className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-4 transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-background">
              <Languages className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{t("language")}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{t("languageDescription")}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
          </Link>

          {/* Privacy */}
          <Link
            href={privacyHref}
            className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-4 transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-background">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{t("privacy")}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{t("privacyDescription")}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
          </Link>

          {/* Messages */}
          <Link
            href={messagesHref}
            className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-4 transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-background">
              <MessageCircle className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{t("messages")}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{t("messagesDescription")}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
          </Link>

          {/* Notifications */}
          <Link
            href={notificationsHref}
            className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-4 transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-background">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{t("notifications")}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{t("notificationsDescription")}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
          </Link>

          {/* Sessions */}
          <Link
            href={sessionsHref}
            className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-4 transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-background">
              <MonitorSmartphone className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{t("sessions")}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{t("sessionsDescription")}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </main>
  );
}
