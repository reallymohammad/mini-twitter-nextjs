//app\[locale]\(main)\a\[accountId]\messages\layout.tsx
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { getConversationsForUser } from "@/lib/dm/queries/conversations";
import MessagesContainer from "@/components/messages/MessagesContainer";
import { readAccountSession } from "@/lib/session/guards/accountGuard";

interface Props {
  children: ReactNode;
  params: Promise<{
    locale: string;
    accountId: string;
  }>;
}

type StatusType = "conflict" | "rotation" | "temporaryError";

function MessagesStatus({
  message,
}: {
  message: string;
}) {
  return (
    <div className="flex h-full min-h-[300px] items-center justify-center p-8">
      <div
        role="status"
        className="max-w-md rounded-2xl border border-border bg-card px-5 py-6 text-center text-sm leading-7 text-muted-foreground"
      >
        {message}
      </div>
    </div>
  );
}

export default async function MessagesLayout({
  children,
  params,
}: Props) {
  const { locale, accountId } = await params;

  const auth = await readAccountSession(accountId);

  switch (auth.status) {
    case "UNAUTHENTICATED":
    case "REAUTH_REQUIRED":
      redirect(`/${locale}/login`);

    case "ACCOUNT_MISMATCH":
      notFound();

    case "INSTALLATION_CONFLICT":
    case "ROTATION_IN_PROGRESS":
    case "TEMPORARY_ERROR": {
      const t = await getTranslations("messagesSessionStatus");

      const messageKey: Record<StatusType, string> = {
        conflict: t("conflict"),
        rotation: t("rotation"),
        temporaryError: t("temporaryError"),
      };

      const statusKey: StatusType =
        auth.status === "INSTALLATION_CONFLICT"
          ? "conflict"
          : auth.status === "ROTATION_IN_PROGRESS"
            ? "rotation"
            : "temporaryError";

      return (
        <div className="h-[calc(100dvh-64px)] w-full">
          <MessagesStatus message={messageKey[statusKey]} />
        </div>
      );
    }

    case "AUTHENTICATED":
      break;
  }

  // فقط پس از تأیید Session و تطبیق حساب، اطلاعات گفتگوها واکشی می‌شوند.
const conversations = await getConversationsForUser(
  auth.session.userId,
);
  return (
    <MessagesContainer
      conversations={conversations}
      locale={locale}
      accountId={accountId}
    >
      {children}
    </MessagesContainer>
  );
}
