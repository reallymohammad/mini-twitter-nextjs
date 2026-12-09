//app\[locale]\(main)\a\[accountId]\messages\[conversationId]\page.tsx
import { notFound } from "next/navigation";
import ChatWindow from "@/components/messages/ChatWindow/ChatWindow";
import { getConversationDetails } from "@/lib/dm/actions";
import { getCurrentAccountContext } from "@/lib/session";

interface PageProps {
  params: Promise<{
    locale: string;
    accountId: string;
    conversationId: string;
  }>;
}

export default async function ConversationPage({ params }: PageProps) {
  const { locale, accountId, conversationId } = await params;

  const currentAccountContext = await getCurrentAccountContext();

  if (
    !currentAccountContext ||
    currentAccountContext.deviceAccountId !== accountId
  ) {
    notFound();
  }

  const data = await getConversationDetails(conversationId);

  if (!data || !data.otherUser) {
    notFound();
  }

  const recipient = {
    id: data.otherUser.id,
    name: data.otherUser.fullName,
    username: data.otherUser.username,
    image: data.otherUser.avatarUrl,
  };

  return (
    <ChatWindow
      conversationId={data.id}
      currentUserId={currentAccountContext.user.id}
      recipient={recipient}
      messages={data.messages}
      locale={locale}
      accountId={accountId}

    />
  );
}