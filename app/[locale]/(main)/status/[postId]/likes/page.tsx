import { redirect } from "next/navigation";
import { getCurrentAccountContext } from "@/lib/session";
import { useAuthPrompt } from "@/components/auth/AuthPromptProvider";

interface Props {
  params: Promise<{
    locale: string;
    postId: string;
  }>;
}

export default async function LikesPage({ params }: Props) {
  const { locale, postId } = await params;
  const { openAuthPrompt } = useAuthPrompt();

  const accountContext = await getCurrentAccountContext();

  if (!accountContext) {
    openAuthPrompt();
      return;
  }

  redirect(
    `/${locale}/a/${accountContext.deviceAccountId}/status/${encodeURIComponent(postId)}/likes`,
  );
}