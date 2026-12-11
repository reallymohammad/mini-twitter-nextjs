import { redirect } from "next/navigation";
import { getCurrentAccountContext } from "@/lib/session";

type Props = {
  params: Promise<{
    locale: string;
    username: string;
  }>;
  searchParams: Promise<{
    q?: string | string[];
    page?: string | string[];
  }>;
};

export default async function FollowingPage({
  params,
  searchParams,
}: Props) {
  const [{ locale, username }, sp, context] = await Promise.all([
    params,
    searchParams,
    getCurrentAccountContext(),
  ]);

  if (!context) {
    redirect(`/${locale}/login`);
  }

  const query = new URLSearchParams();

  const q = Array.isArray(sp.q) ? sp.q[0] : sp.q;
  const page = Array.isArray(sp.page) ? sp.page[0] : sp.page;

  if (q) query.set("q", q);
  if (page) query.set("page", page);

  const suffix = query.toString();

  redirect(
    `/${locale}/a/${context.deviceAccountId}/profile/${encodeURIComponent(username)}/following${suffix ? `?${suffix}` : ""}`,
  );
}