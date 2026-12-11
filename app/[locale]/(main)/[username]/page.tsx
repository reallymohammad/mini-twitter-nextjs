import { redirect } from "next/navigation";
import { getCurrentAccountContext } from "@/lib/session";
import ProfilePageContent from "@/components/profile/ProfilePageContent";

interface Props {
  params: Promise<{
    locale: string;
    username: string;
  }>;
  searchParams: Promise<{ tab?: string }>;
}

export default async function PublicProfilePage({
  params,
  searchParams,
}: Props) {
  const { username, locale } = await params;
  const { tab = "posts" } = await searchParams;

  const currentAccountContext = await getCurrentAccountContext();

  if (currentAccountContext) {
    redirect(
      `/${locale}/a/${currentAccountContext.deviceAccountId}/profile/${encodeURIComponent(username)}?tab=${encodeURIComponent(tab)}`,
    );
  }

  return (
    <ProfilePageContent
      username={username}
      locale={locale}
      tab={tab}
      currentAccountContext={null}
    />
  );
}