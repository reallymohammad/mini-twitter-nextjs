import { redirect } from "next/navigation";
import { getCurrentAccountContext } from "@/lib/session";

interface Props {
  params: Promise<{
    locale: string;
    postId: string;
  }>;
}

export default async function LikesPage({ params }: Props) {
  const { locale, postId } = await params;

  const accountContext = await getCurrentAccountContext();

  if (!accountContext) {
    redirect(`/${locale}/login`);
    
  }

  redirect(
    `/${locale}/a/${accountContext.deviceAccountId}/status/${encodeURIComponent(postId)}/likes`,
  );
}