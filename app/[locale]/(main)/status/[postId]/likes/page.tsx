//app\[locale]\(main)\a\[accountId]\status\[postId]\likes\page.tsx
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, User } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { readAccountSession } from "@/lib/session/guards/accountGuard";
import { getVisiblePostWhere } from "@/lib/prisma/postInclude";
import FollowButton from "@/components/user/FollowButton";

interface Props {
  params: Promise<{
    locale: string;
    accountId: string;
    postId: string;
  }>;
}

export default async function LikesPage({ params }: Props) {
const { locale, accountId, postId } = await params;

const auth = await readAccountSession(accountId);

if (
  auth.status === "UNAUTHENTICATED" ||
  auth.status === "REAUTH_REQUIRED"
) {
  redirect(`/${locale}/login`);
}

if (auth.status === "ACCOUNT_MISMATCH") {
  notFound();
}

if (auth.status !== "AUTHENTICATED") {
  return null;
}

const currentUserId = auth.session.userId;

  const post = await prisma.post.findFirst({
  where: {
    id: postId,
    ...getVisiblePostWhere(currentUserId, {
      includeBlockedByViewer: true,
    }),
  },
  select: { id: true },
});


  if (!post) notFound();

  const visibleLikerWhere = {
    deletedAt: null,

    // از هر دو سمت بلاک را بررسی می‌کنیم:
    // blockedBy: این کاربر، بیننده را بلاک کرده است.
    // blocking: بیننده را این کاربر بلاک کرده است.
    ...(currentUserId
      ? {
          blockedBy: {
            none: { blockerId: currentUserId },
          },
          blocking: {
            none: { blockedId: currentUserId },
          },
        }
      : {}),

    OR: [
      { isPrivate: false },
      ...(currentUserId
        ? [
            { id: currentUserId },
            {
              followers: {
                some: {
                  followerId: currentUserId,
                  status: "ACCEPTED" as const,
                },
              },
            },
          ]
        : []),
    ],
  };

  const likes = await prisma.like.findMany({
    where: {
      postId,
      user: { is: visibleLikerWhere },
    },
    orderBy: { createdAt: "desc" },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          fullName: true,
          avatarUrl: true,
          bio: true,
        },
      },
    },
  });

  const followingIds = new Set<string>();

  if (currentUserId && likes.length > 0) {
    const follows = await prisma.follow.findMany({
      where: {
        followerId: currentUserId,
        followingId: { in: likes.map(({ user }) => user.id) },
        status: "ACCEPTED",
      },
      select: { followingId: true },
    });

    for (const follow of follows) {
      followingIds.add(follow.followingId);
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-2xl border-x border-border">
      <div className="sticky top-0 z-10 flex items-center gap-6 border-b border-border bg-background/80 px-4 py-3 backdrop-blur-md">
        <Link
          href={`/${locale}/a/${accountId}/status/${postId}`}
          className="-ml-2 rounded-full p-2 transition-colors hover:bg-muted"
          aria-label="Back to post"
        >
          <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
        </Link>

        <h1 className="text-xl font-bold">Liked by</h1>
      </div>

      <div className="divide-y divide-border">
        {likes.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            No likes yet.
          </p>
        ) : (
          likes.map(({ user }) => (
            <div
              key={user.id}
              className="flex items-center justify-between p-4 transition-colors hover:bg-muted/30"
            >
              <Link
                href={`/${locale}/a/${accountId}/profile/${user.username}`}
                className="flex min-w-0 flex-1 items-start gap-3 pr-2"
              >
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted">
                  {user.avatarUrl ? (
                    <Image
                      src={user.avatarUrl}
                      alt={user.fullName || user.username}
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <User className="h-5 w-5 text-muted-foreground" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold hover:underline">
                    {user.fullName || user.username}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    @{user.username}
                  </p>
                  {user.bio && (
                    <p className="mt-1 line-clamp-2 text-sm text-foreground/90">
                      {user.bio}
                    </p>
                  )}
                </div>
              </Link>

              <FollowButton
              accountId={accountId}

                targetUserId={user.id}
                initialIsFollowing={followingIds.has(user.id)}
                currentUserId={currentUserId}
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
