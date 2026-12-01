import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, MonitorSmartphone } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { getLocationFromIp } from "@/lib/geoip";
import {
  getActiveSession,
  getSessionCookiePayload,
  hashToken,
} from "@/lib/session";
import SessionsClient from "./SessionsClient";

interface Props {
  params: Promise<{
    locale: string;
  }>;
}

type ConnectedAccount = {
  id: string;
  username: string;
  fullName: string | null;
  isActive: boolean;
};

export default async function SessionsPage({ params }: Props) {
  const { locale } = await params;
  const activeSession = await getActiveSession();

  if (!activeSession || activeSession.user.deletedAt) {
    redirect(`/${locale}/signin`);
  }

  const t = await getTranslations("Settings.Sessions");
  const settingsHref = `/${locale}/settings`;

  const now = new Date();
  const payload = await getSessionCookiePayload();

  const entries = (payload?.accounts ?? []).filter(
    (entry) =>
      typeof entry.sessionId === "string" &&
      entry.sessionId.length > 0 &&
      typeof entry.userId === "string" &&
      entry.userId.length > 0 &&
      typeof entry.token === "string" &&
      entry.token.length > 0,
  );

  const tokenHashes = Array.from(
    new Set(entries.map((entry) => hashToken(entry.token))),
  );

  const [
    sessions,
    loginHistoryRecords,
    connectedSessions,
    securitySettings,
  ] = await Promise.all([
    prisma.session.findMany({
      where: {
        userId: activeSession.userId,
        revokedAt: null,
        tokenVersion: activeSession.user.tokenVersion,
        expiresAt: {
          gt: now,
        },
        absoluteExpiresAt: {
          gt: now,
        },
      },
      orderBy: {
        lastSeenAt: "desc",
      },
      select: {
        id: true,
        device: true,
        deviceLabel: true,
        ip: true,
        expiresAt: true,
        createdAt: true,
        lastSeenAt: true,
      },
    }),

    prisma.sessionHistory.findMany({
      where: {
        userId: activeSession.userId,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 20,
      select: {
        id: true,
        ip: true,
        country: true,
        city: true,
        device: true,
        browser: true,
        os: true,
        createdAt: true,
      },
    }),

    tokenHashes.length > 0
      ? prisma.session.findMany({
          where: {
            tokenHash: {
              in: tokenHashes,
            },
            revokedAt: null,
            expiresAt: {
              gt: now,
            },
            absoluteExpiresAt: {
              gt: now,
            },
            user: {
              deletedAt: null,
            },
          },
          select: {
            id: true,
            userId: true,
            tokenHash: true,
            tokenVersion: true,
            user: {
              select: {
                username: true,
                fullName: true,
                tokenVersion: true,
              },
            },
          },
        })
      : Promise.resolve([]),

    prisma.userSecuritySettings.findUnique({
      where: {
        userId: activeSession.userId,
      },
      select: {
        loginAlerts: true,
      },
    }),
  ]);

  const connectedByTokenHash = new Map(
    connectedSessions.map((session) => [session.tokenHash, session]),
  );

  // از نمایش چندباره یک حساب در صورت وجود چند Session جلوگیری می‌کند.
  const accountsByUserId = new Map<string, ConnectedAccount>();

  for (const entry of entries) {
    const session = connectedByTokenHash.get(hashToken(entry.token));

    if (
      !session ||
      session.id !== entry.sessionId ||
      session.userId !== entry.userId ||
      session.tokenVersion !== session.user.tokenVersion
    ) {
      continue;
    }

    const existingAccount = accountsByUserId.get(session.userId);
    const isActive = session.id === activeSession.id;

    accountsByUserId.set(session.userId, {
      id: session.userId,
      username: session.user.username,
      fullName: session.user.fullName,
      isActive: existingAccount?.isActive === true || isActive,
    });
  }

  const accounts = Array.from(accountsByUserId.values()).sort((a, b) => {
    if (a.isActive === b.isActive) {
      return a.username.localeCompare(b.username);
    }

    return a.isActive ? -1 : 1;
  });

  // برای IPهای تکراری فقط یک درخواست موقعیت مکانی ارسال می‌شود.
  const locationRequests = new Map<string, Promise<string | null>>();

  function resolveLocation(ip: string | null): Promise<string | null> {
    if (!ip || ip === "Unknown") {
      return Promise.resolve(null);
    }

    let request = locationRequests.get(ip);

    if (!request) {
      request = getLocationFromIp(ip);
      locationRequests.set(ip, request);
    }

    return request;
  }

  const formattedSessions = await Promise.all(
    sessions.map(async (session) => ({
      id: session.id,
      device: session.deviceLabel ?? session.device,
      ip: session.ip,
      location: await resolveLocation(session.ip),
      expiresAt: session.expiresAt,
      createdAt: session.createdAt,
      lastSeenAt: session.lastSeenAt,
    })),
  );

  const formattedHistory = loginHistoryRecords.map((item) => {
    const locParts = [item.city, item.country].filter(Boolean);
    const location = locParts.length > 0 ? locParts.join(", ") : null;

    const devParts = [item.browser, item.os].filter(Boolean);

    const device =
      devParts.length > 0
        ? `${devParts.join(" on ")} (${item.device ?? "Device"})`
        : item.device;

    return {
      id: item.id,
      ip: item.ip,
      location,
      device,
      createdAt: item.createdAt,
    };
  });

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-xl px-4 py-8">
        <header className="mb-6">
          <Link
            href={settingsHref}
            aria-label={t("back")}
            className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-full border border-border transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
          >
            <ArrowLeft
              className="h-5 w-5 rtl:rotate-180"
              aria-hidden="true"
            />
          </Link>

          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-muted/40">
            <MonitorSmartphone className="h-5 w-5" aria-hidden="true" />
          </div>

          <h1 className="text-lg font-bold">{t("title")}</h1>

          <p className="mt-1 text-sm text-muted-foreground">
            {t("description")}
          </p>
        </header>

        <SessionsClient
          locale={locale}
          accounts={accounts}
          sessions={formattedSessions}
          loginHistory={formattedHistory}
          activeSessionId={activeSession.id}
          initialLoginAlerts={securitySettings?.loginAlerts ?? true}
        />
      </div>
    </main>
  );
}
