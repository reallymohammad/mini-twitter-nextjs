//app\[locale]\(main)\a\[accountId]\messages\[conversationId]\page.tsx
import { notFound, redirect } from "next/navigation";

import ChatWindow from "@/components/messages/ChatWindow/ChatWindow";
import { getConversationDetailsForUser } from "@/lib/dm/queries/conversationDetails";
import { readAccountSession } from "@/lib/session/guards/accountGuard";

interface PageProps {
  params: Promise<{
    locale: string;
    accountId: string;
    conversationId: string;
  }>;
}

export default async function ConversationPage({
  params,
}: PageProps) {
  const { locale, accountId, conversationId } = await params;

  const auth = await readAccountSession(accountId);

  switch (auth.status) {
    case "UNAUTHENTICATED":
    case "REAUTH_REQUIRED":
      redirect(`/${locale}/login`);

    case "ACCOUNT_MISMATCH":
      notFound();

    case "ROTATION_IN_PROGRESS":
    case "INSTALLATION_CONFLICT":
    case "TEMPORARY_ERROR":
      // وضعیت‌ها در MessagesLayout مدیریت می‌شوند.
      // اینجا نباید اطلاعات گفتگو واکشی شود.
      return null;

    case "AUTHENTICATED":
      break;
  }

const data = await getConversationDetailsForUser(
  auth.session.userId,
  conversationId,
);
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
      currentUserId={auth.session.userId}
      recipient={recipient}
      messages={data.messages}
      locale={locale}
      accountId={accountId}
    />
  );
}
