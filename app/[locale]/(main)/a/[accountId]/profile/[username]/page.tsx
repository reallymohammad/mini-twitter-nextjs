//app\[locale]\(main)\a\[accountId]\profile\[username]\page.tsx
import { notFound, redirect } from "next/navigation";
import { getCurrentAccountContext } from "@/lib/session";
import ProfilePageContent from "@/components/profile/ProfilePageContent";

interface Props {
  params: Promise<{
    locale: string;
    accountId: string;
    username: string;
  }>;
  searchParams: Promise<{ tab?: string }>;
}

export default async function ProfilePage({
  params,
  searchParams,
}: Props) {
  const { username, locale, accountId } = await params;
  const { tab = "posts" } = await searchParams;

  const currentAccountContext = await getCurrentAccountContext();

  // This route belongs only to the currently active DeviceAccount.
  if (!currentAccountContext) {
  redirect(`/${locale}/login`);
}

if (currentAccountContext.deviceAccountId !== accountId) {
  notFound();
}
  return (
    <ProfilePageContent
      username={username}
      locale={locale}
      tab={tab}
      currentAccountContext={currentAccountContext}
    />
  );
}
