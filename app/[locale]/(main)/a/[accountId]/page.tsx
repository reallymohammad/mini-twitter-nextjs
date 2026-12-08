
import { redirect } from "next/navigation";

import FeedTabs from "@/components/feed/FeedTabs";
import {
  getCurrentUser,
  readActiveSession,
} from "@/lib/session";

interface HomePageProps {
  params: Promise<{
    locale: string;
    accountId: string;
  }>;
}

export default async function HomePage({ params }: HomePageProps) {
  const { locale, accountId } = await params;

  const auth = await readActiveSession();

  if (auth.status !== "AUTHENTICATED") {
    redirect(`/${locale}/login`);
  }

  const activeDeviceAccountId = auth.session.deviceAccountId;

  if (!activeDeviceAccountId) {
    redirect(`/${locale}/login`);
  }

  // A URL must never display another account's private workspace.
  if (accountId !== activeDeviceAccountId) {
    redirect(`/${locale}/a/${activeDeviceAccountId}`);
  }

  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect(`/${locale}/login`);
  }

  return (
    <main className="min-h-screen">
      <FeedTabs currentUserId={currentUser.id} />
    </main>
  );
}
