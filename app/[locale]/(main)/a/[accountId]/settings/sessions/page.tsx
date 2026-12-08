//app\[locale]\(main)\a\[accountId]\settings\sessions\page.tsx

import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, MonitorSmartphone } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { getLocationFromIp } from "@/lib/geoip";
import {
  FamilyRevocationLockError,
  getSessionTokenForSlot,
  hashToken,
  isWellFormedToken,
  listInstallationAccounts,
  readActiveSession,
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

type PageStatus = "CONFLICT" | "ROTATION" | "TEMPORARY_ERROR";

function getStatusMessage(
  locale: string,
  status: PageStatus,
): string {
  if (locale === "fa") {
    switch (status) {
      case "CONFLICT":
        return "برای این حساب چند نشست معتبر روی همین دستگاه شناسایی شده است. برای حفظ امنیت، اطلاعات نشست‌ها فعلاً نمایش داده نمی‌شود.";
      case "ROTATION":
        return "نشست شما در حال به‌روزرسانی است. چند لحظه دیگر دوباره تلاش کنید.";
      default:
        return "در حال حاضر سرویس نشست‌ها موقتاً در دسترس نیست. لطفاً دوباره تلاش کنید.";
    }
  }

  if (locale === "ar") {
    switch (status) {
      case "CONFLICT":
        return "تم اكتشاف عدة جلسات صالحة لهذا الحساب على هذا الجهاز. لن يتم عرض معلومات الجلسات مؤقتًا حفاظًا على الأمان.";
      case "ROTATION":
        return "يتم تحديث جلستك حاليًا. يرجى المحاولة مرة أخرى بعد لحظات.";
      default:
        return "خدمة الجلسات غير متاحة مؤقتًا. يرجى المحاولة مرة أخرى.";
    }
  }

  switch (status) {
    case "CONFLICT":
      return "Multiple valid sessions for this account were detected on this device. Session details are hidden for security.";
    case "ROTATION":
      return "Your session is being refreshed. Please try again in a moment.";
    default:
      return "The sessions service is temporarily unavailable. Please try again.";
  }
}

function StatusMessage({
  locale,
  status,
}: {
  locale: string;
  status: PageStatus;
}) {
  return (
    <div
      role="status"
      className="rounded-2xl border border-border bg-card px-4 py-5 text-sm leading-7 text-muted-foreground"
    >
      {getStatusMessage(locale, status)}
    </div>
  );
}

export default async function SessionsPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations("Settings.Sessions");

  let auth;

  try {
    auth = await readActiveSession();
  } catch (error) {
    if (error instanceof FamilyRevocationLockError) {
      return (
        <main className="min-h-screen bg-background">
          <div className="mx-auto max-w-xl px-4 py-8">
            <header className="mb-6">
              <h1 className="text-lg font-bold">{t("title")}</h1>
            </header>
            <StatusMessage locale={locale} status="TEMPORARY_ERROR" />
          </div>
        </main>
      );
    }

    throw error;
  }

  switch (auth.status) {
    case "UNAUTHENTICATED":
    case "REAUTH_REQUIRED":
      redirect(`/${locale}/signin`);

    case "INSTALLATION_CONFLICT":
      return (
        <main className="min-h-screen bg-background">
          <div className="mx-auto max-w-xl px-4 py-8">
            <header className="mb-6">
              <h1 className="text-lg font-bold">{t("title")}</h1>
            </header>
            <StatusMessage locale={locale} status="CONFLICT" />
          </div>
        </main>
      );

    case "ROTATION_IN_PROGRESS":
      return (
        <main className="min-h-screen bg-background">
          <div className="mx-auto max-w-xl px-4 py-8">
            <header className="mb-6">
              <h1 className="text-lg font-bold">{t("title")}</h1>
            </header>
            <StatusMessage locale={locale} status="ROTATION" />
          </div>
        </main>
      );

    case "AUTHENTICATED":
      break;
  }

  const activeSession = auth.session;
  const settingsHref = `/${locale}/settings`;
  const now = new Date();

  const currentUser = await prisma.user.findFirst({
    where: {
      id: activeSession.userId,
      deletedAt: null,
    },
    select: {
      tokenVersion: true,
    },
  });

  if (!currentUser) {
    redirect(`/${locale}/signin`);
  }

  const [
    sessions,
    loginHistoryRecords,
    memberships,
    securitySettings,
  ] = await Promise.all([
    prisma.session.findMany({
      where: {
        userId: activeSession.userId,
        revokedAt: null,
        tokenVersion: currentUser.tokenVersion,
        expiresAt: {
          gt: now,
        },
        absoluteExpiresAt: {
          gt: now,
        },
        deviceAccount: {
          is: {
            userId: activeSession.userId,
            installation: {
              is: {
                revokedAt: null,
              },
            },
          },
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

    listInstallationAccounts(activeSession.installationId),

    prisma.userSecuritySettings.findUnique({
      where: {
        userId: activeSession.userId,
      },
      select: {
        loginAlerts: true,
      },
    }),
  ]);

  // هر حساب فقط وقتی متصل محسوب می‌شود که توکن همان Slot
  // به همان DeviceAccount و Installation تعلق داشته باشد.
  const connectedResults = await Promise.all(
    memberships.map(async (membership) => {
      const token = await getSessionTokenForSlot(membership.slot);

      if (!isWellFormedToken(token)) {
        return null;
      }

      const session = await prisma.session.findUnique({
        where: {
          tokenHash: hashToken(token),
        },
        select: {
          id: true,
          userId: true,
          tokenVersion: true,
          revokedAt: true,
          expiresAt: true,
          absoluteExpiresAt: true,
          user: {
            select: {
              username: true,
              fullName: true,
              tokenVersion: true,
              deletedAt: true,
            },
          },
          deviceAccount: {
            select: {
              id: true,
              installationId: true,
              slot: true,
            },
          },
        },
      });

      if (
        !session ||
        session.revokedAt !== null ||
        session.expiresAt <= now ||
        session.absoluteExpiresAt <= now ||
        session.user.deletedAt !== null ||
        session.tokenVersion !== session.user.tokenVersion ||
        session.userId !== membership.userId ||
        session.deviceAccount?.id !== membership.id ||
        session.deviceAccount.installationId !==
          activeSession.installationId ||
        session.deviceAccount.slot !== membership.slot
      ) {
        return null;
      }

      return {
        id: session.userId,
        username: session.user.username,
        fullName: session.user.fullName,
        isActive: session.id === activeSession.id,
      } satisfies ConnectedAccount;
    }),
  );

  const accountsByUserId = new Map<string, ConnectedAccount>();

  for (const account of connectedResults) {
    if (!account) continue;

    const existing = accountsByUserId.get(account.id);

    accountsByUserId.set(account.id, {
      ...account,
      isActive: existing?.isActive === true || account.isActive,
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
