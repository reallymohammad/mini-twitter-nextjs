
import { redirect, notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { getCurrentAccountContext } from "@/lib/session";
import AccountList from "@/components/settings/AccountList";

interface PageProps {
  params: Promise<{
    locale: string;
    accountId: string;
  }>;
}

export default async function MutedPage({ params }: PageProps) {
  const { locale, accountId } = await params;

  const accountContext = await getCurrentAccountContext();

  if (!accountContext) {
    redirect(`/${locale}/login`);
  }

  if (accountContext.deviceAccountId !== accountId) {
    notFound();
  }

  const t = await getTranslations("Settings.Muted");

  return (
    <AccountList
      title={t("title")}
      emptyText={t("empty")}
      removeText={t("unmute")}
      listEndpoint="/api/user/muted"
      removeEndpoint="/api/mute"
    />
  );
}
