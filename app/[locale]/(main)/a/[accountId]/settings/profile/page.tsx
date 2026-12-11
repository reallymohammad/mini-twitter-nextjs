
import { redirect, notFound } from "next/navigation";

import { getCurrentAccountContext } from "@/lib/session";
import EditProfileForm from "@/components/settings/EditProfileForm";

interface Props {
  params: Promise<{ locale: string; accountId: string }>;
}

export default async function EditProfilePage({ params }: Props) {
  const { locale, accountId } = await params;

  const accountContext = await getCurrentAccountContext();

  if (!accountContext) {
    redirect(`/${locale}/login`);
  }

  if (accountContext.deviceAccountId !== accountId) {
    notFound();
  }

  const user = accountContext.user;

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-xl px-4 py-8">
        <h1 className="mb-6 text-lg font-bold">Edit profile</h1>

        <EditProfileForm
          locale={locale}
          accountId={accountId}
          initialData={{
            fullName: user.fullName,
            bio: user.bio ?? "",
            location: user.location ?? "",
            website: user.website ?? "",
            birthDate: user.birthDate
              ? new Date(user.birthDate).toISOString().split("T")[0]
              : "",
            avatarUrl: user.avatarUrl ?? "",
            coverImageUrl: user.coverImageUrl ?? "",
            isPrivate: user.isPrivate ?? false,
          }}
          username={user.username}
        />
      </div>
    </main>
  );
}
