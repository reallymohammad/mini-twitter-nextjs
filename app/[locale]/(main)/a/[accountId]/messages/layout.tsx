
//app\[locale]\(main)\a\[accountId]\messages\layout.tsx
import { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getConversations } from "@/lib/dm/actions";
import { getCurrentAccountContext } from "@/lib/session";
import MessagesContainer from "@/components/messages/MessagesContainer";

interface MessagesLayoutProps {
  children: ReactNode;
  params: Promise<{
    locale: string;
    accountId: string;
  }>;
}

export default async function MessagesLayout({
  children,
  params,
}: MessagesLayoutProps) {
  const { locale, accountId } = await params;

  const currentAccountContext = await getCurrentAccountContext();

  if (
    !currentAccountContext ||
    currentAccountContext.deviceAccountId !== accountId
  ) {
    notFound();
  }

  const conversations = await getConversations();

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
