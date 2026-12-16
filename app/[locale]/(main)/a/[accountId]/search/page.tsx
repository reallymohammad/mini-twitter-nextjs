import Link from "next/link";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { readAccountSession } from "@/lib/session/guards/accountGuard";

import {
  searchPostsTop,
  searchPostsLatest,
  searchUsers,
  type SearchPostResult,
  type SearchUserResult,
} from "@/lib/search/query";

import { SearchTabs } from "@/components/search/SearchTabs";
import PostCard from "@/components/post/PostCard";
import FollowButton from "@/components/user/FollowButton";
import { PostWithRelations } from "@/lib/types/post";

type Tab = "top" | "latest" | "people";

function getTab(v: unknown): Tab {
  return v === "latest" || v === "people" || v === "top" ? v : "top";
}

function buildHref(
  locale: string,
  accountId: string,
  q: string,
  tab: Tab,
  extra?: Record<string, string>
) {
  const sp = new URLSearchParams();
  sp.set("q", q);
  sp.set("tab", tab);

  if (extra) {
    for (const [k, val] of Object.entries(extra)) {
      sp.set(k, val);
    }
  }

  return `/${locale}/a/${accountId}/search?${sp.toString()}`;
}

/**
 * تبدیل دیتای بهینه‌شده جستجوی خام SQL به اینترفیس استاندارد PostWithRelations
 */
function toPostWithRelations(
  post: SearchPostResult,
  currentUserId?: string
): PostWithRelations {
  return {
    id: post.id,
    content: post.content,
    mediaUrls: post.mediaUrls ?? [],
    createdAt: new Date(post.createdAt),
    updatedAt: new Date(post.createdAt),
    deletedAt: null,
    authorId: post.author.id,
    replyToId: post.replyToId,
    quoteOfId: post.quoteOf?.id ?? null,
    author: {
      id: post.author.id,
      username: post.author.username,
      fullName: post.author.fullName,
      avatarUrl: post.author.avatarUrl,
      badge: post.author.badge,
      isPrivate: false,
    },
    replyTo: post.replyToUsername
      ? ({
          id: post.replyToId!,
          author: {
            username: post.replyToUsername,
          },
        } as any)
      : null,
    quoteOf: post.quoteOf
      ? ({
          id: post.quoteOf.id,
          content: post.quoteOf.content,
          createdAt: new Date(post.quoteOf.createdAt),
          mediaUrls: [],
          author: {
            username: post.quoteOf.author.username,
            fullName: post.quoteOf.author.fullName,
            avatarUrl: post.quoteOf.author.avatarUrl,
            badge: "NONE",
            isPrivate: false,
          },
        } as any)
      : null,
    _count: {
      likes: post.counts.likes,
      reposts: post.counts.reposts,
      replies: post.counts.replies,
      bookmarks: post.counts.bookmarks,
      quotes: 0,
    },
    likes:
      post.viewer.isLiked && currentUserId
        ? [{ userId: currentUserId }]
        : [],
    reposts:
      post.viewer.isReposted && currentUserId
        ? [{ userId: currentUserId }]
        : [],
    bookmarks:
      post.viewer.isBookmarked && currentUserId
        ? [{ userId: currentUserId }]
        : [],
    pinnedBy: [],
  } as unknown as PostWithRelations;
}

export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{
    locale: string;
    accountId: string;
  }>;
  searchParams: Promise<{
    q?: string;
    tab?: string;
    page?: string;
  }>;
}) {
  const [{ locale, accountId }, sp] = await Promise.all([
    params,
    searchParams,
  ]);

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

  const viewerId = auth.session.userId;

  const q = (sp.q ?? "").trim();
  const tab = getTab(sp.tab);
  const page = Math.max(1, Number(sp.page ?? "1") || 1);

  if (!q) {
    redirect(`/${locale}/a/${accountId}`);
  }

  let posts: SearchPostResult[] = [];
  let users: SearchUserResult[] = [];
  let usersHasMore = false;

  if (tab === "top") {
    const [postsRes, usersRes] = await Promise.all([
      searchPostsTop({ query: q, viewerId, limit: 20 }),
      searchUsers({ query: q, viewerId, limit: 5, offset: 0 }),
    ]);

    posts = postsRes.items;
    users = usersRes.items;
    usersHasMore = usersRes.hasMore;
  }

  if (tab === "latest") {
    const res = await searchPostsLatest({
      query: q,
      viewerId,
      limit: 20,
    });

    posts = res.items;
  }

  if (tab === "people") {
    const offset = (page - 1) * 20;

    const res = await searchUsers({
      query: q,
      viewerId,
      limit: 20,
      offset,
    });

    users = res.items;
    usersHasMore = res.hasMore;
  }

  return (
    <div className="min-h-screen border-x border-border pb-10">
      {/* Sticky Header */}
      <div className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur">
        <div className="px-4 py-3">
          <div className="text-xs text-muted-foreground">
            Search results for
          </div>

          <h1 className="truncate text-lg font-bold text-foreground">
            &ldquo;{q}&rdquo;
          </h1>
        </div>

        {/* Tab Bar */}
        <SearchTabs
          locale={locale}
          accountId={accountId}
          query={q}
        />
      </div>

      {/* Main Content Area */}
      <div>
        {tab === "top" && (
          <div>
            {/* People suggestions */}
            {users.length > 0 && (
              <section className="border-b border-border">
                <div className="px-4 py-3">
                  <h2 className="text-base font-bold text-foreground">
                    People
                  </h2>
                </div>

                <div className="divide-y divide-border">
                  {users.map((u) => (
                    <UserRow
                      key={u.id}
                      locale={locale}
                      accountId={accountId}
                      user={u}
                      currentUserId={viewerId}
                    />
                  ))}
                </div>

                {usersHasMore && (
                  <Link
                    href={buildHref(
                      locale,
                      accountId,
                      q,
                      "people"
                    )}
                    className="block px-4 py-3 text-sm font-medium text-primary transition hover:bg-accent/40"
                  >
                    View all people
                  </Link>
                )}
              </section>
            )}

            {/* Posts */}
            <section>
              {posts.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  No posts found matching &ldquo;{q}&rdquo;
                </div>
              ) : (
                <div>
                  {posts.map((p) => (
                    <PostCard
                      key={p.id}
                      post={toPostWithRelations(p, viewerId)}
                      currentUserId={viewerId}
                      locale={locale}
                      accountId={accountId}
fallbackHref={`/${locale}/a/${accountId}`}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "latest" && (
          <section>
            {posts.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No recent posts found matching &ldquo;{q}&rdquo;
              </div>
            ) : (
              <div>
                {posts.map((p) => (
                 <PostCard
  key={p.id}
  post={toPostWithRelations(p, viewerId)}
  currentUserId={viewerId}
  locale={locale}
  accountId={accountId}
  fallbackHref={`/${locale}/a/${accountId}`}
/>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === "people" && (
          <section>
            {users.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No users found matching &ldquo;{q}&rdquo;
              </div>
            ) : (
              <div className="divide-y divide-border">
                {users.map((u) => (
                  <UserRow
                    key={u.id}
                    locale={locale}
                    accountId={accountId}
                    user={u}
                    currentUserId={viewerId}
                  />
                ))}
              </div>
            )}

            {/* Pagination */}
            <div className="flex items-center justify-between border-t border-border p-4">
              <Link
                aria-disabled={page <= 1}
                className={[
                  "rounded-full border border-border px-4 py-2 text-sm font-medium transition",
                  page <= 1
                    ? "pointer-events-none opacity-40"
                    : "hover:bg-accent",
                ].join(" ")}
                href={buildHref(
                  locale,
                  accountId,
                  q,
                  "people",
                  { page: String(page - 1) }
                )}
              >
                Previous
              </Link>

              <span className="text-xs text-muted-foreground">
                Page {page}
              </span>

              <Link
                aria-disabled={!usersHasMore}
                className={[
                  "rounded-full border border-border px-4 py-2 text-sm font-medium transition",
                  !usersHasMore
                    ? "pointer-events-none opacity-40"
                    : "hover:bg-accent",
                ].join(" ")}
                href={buildHref(
                  locale,
                  accountId,
                  q,
                  "people",
                  { page: String(page + 1) }
                )}
              >
                Next
              </Link>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/**
 * ردیف کاربری در استایل استاندارد توییتر
 */
function UserRow({
  locale,
  accountId,
  user,
  currentUserId,
}: {
  locale: string;
  accountId: string;
  user: SearchUserResult;
  currentUserId?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 py-3 transition hover:bg-accent/40">
      <Link
        href={`/${locale}/a/${accountId}/profile/${user.username}`}
        className="flex min-w-0 flex-1 gap-3"
      >
        <div className="size-10 shrink-0 overflow-hidden rounded-full bg-muted">
          {user.avatarUrl ? (
            <Image
              src={user.avatarUrl}
              alt={user.username}
              width={40}
              height={40}
              className="size-10 object-cover"
            />
          ) : (
            <div className="flex size-10 items-center justify-center font-bold text-muted-foreground">
              {user.username[0]?.toUpperCase()}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span className="truncate text-sm font-bold text-foreground hover:underline">
              {user.fullName ?? user.username}
            </span>

            <span className="truncate text-xs text-muted-foreground">
              @{user.username}
            </span>
          </div>

          {user.bio && (
            <p className="mt-1 line-clamp-2 break-words text-xs text-muted-foreground">
              {user.bio}
            </p>
          )}

          <div className="mt-1 text-xs tabular-nums text-muted-foreground">
            {user.followersCount.toLocaleString()} followers
          </div>
        </div>
      </Link>

      {/* Follow Button */}
      {currentUserId && currentUserId !== user.id && (
        <div className="shrink-0 pt-0.5">
          <FollowButton
          accountId={accountId}

  targetUserId={user.id}
  currentUserId={currentUserId}
  initialIsFollowing={user.isFollowedByViewer}
/>
        </div>
      )}
    </div>
  );
}
