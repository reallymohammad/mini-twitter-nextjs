import { redirect } from "next/navigation";
import { getCurrentAccountContext } from "@/lib/session";

interface QuotesPageProps {
  params: Promise<{
    postId: string;
    locale: string;
  }>;
}

export default async function QuotesPage({ params }: QuotesPageProps) {
  const { postId, locale } = await params;

  const accountContext = await getCurrentAccountContext();

  if (!accountContext) {
    redirect(`/${locale}/login`);
  }

  redirect(
    `/${locale}/a/${accountContext.deviceAccountId}/status/${encodeURIComponent(postId)}/quotes`,
  );
}