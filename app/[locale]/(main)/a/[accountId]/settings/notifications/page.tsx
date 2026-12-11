
import { redirect, notFound } from "next/navigation";

import { getCurrentAccountContext } from "@/lib/session";
import NotificationSettingsClient from "./NotificationSettingsClient";

interface PageProps {
  params: Promise<{
    locale: string;
    accountId: string;
  }>;
}

export default async function NotificationSettingsPage({
  params,
}: PageProps) {
  const { locale, accountId } = await params;

  const accountContext = await getCurrentAccountContext();

  if (!accountContext) {
    redirect(`/${locale}/login`);
  }

  if (accountContext.deviceAccountId !== accountId) {
    notFound();
  }

  return <NotificationSettingsClient accountId={accountId} />;
}
