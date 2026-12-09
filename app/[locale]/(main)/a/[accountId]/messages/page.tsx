
import { getTranslations } from "next-intl/server";

interface MessagesPageProps {
  params: Promise<{
    locale: string;
    accountId: string;
  }>;
}

export default async function MessagesPage({
  params,
}: MessagesPageProps) {
  const { locale } = await params;

  const t = await getTranslations({
    locale,
    namespace: "messagesEmpty",
  });

  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-muted">
        <span className="text-3xl">✉️</span>
      </div>

      <h2 className="text-xl font-semibold">
        {t("title")}
      </h2>

      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        {t("description")}
      </p>
    </div>
  );
}
