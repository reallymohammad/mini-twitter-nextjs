// app/api/search/suggestions/route.ts
import { type NextRequest, NextResponse } from "next/server";
import { searchUsers } from "@/lib/search/query";
import { readAccountSession } from "@/lib/session/guards/accountGuard";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";

  if (q.length < 1) {
    return NextResponse.json({ users: [] });
  }

 const accountId = req.nextUrl.searchParams.get("accountId");

let viewerId: string | null = null;

if (accountId) {
  const auth = await readAccountSession(accountId);

  switch (auth.status) {
    case "AUTHENTICATED":
      viewerId = auth.session.userId;
      break;

    case "UNAUTHENTICATED":
    case "REAUTH_REQUIRED":
      return NextResponse.json(
        { error: "AUTH_REQUIRED" },
        { status: 401 },
      );

    case "ACCOUNT_MISMATCH":
      return NextResponse.json(
        { error: "ACCOUNT_MISMATCH" },
        { status: 404 },
      );

    default:
      return NextResponse.json(
        { error: auth.status },
        { status: 503 },
      );
  }
} else {
   viewerId = null;
}

  try {
    const { items } = await searchUsers({ query: q, viewerId, limit: 6 });

    return NextResponse.json({
      users: items.map((u) => ({
        id: u.id,
        username: u.username,
        fullName: u.fullName,
        avatarUrl: u.avatarUrl,
        badge: u.badge ?? null,
        bio: u.bio ?? null,
        followersCount: u.followersCount ?? 0,
        isFollowedByViewer: u.isFollowedByViewer ?? false,
      })),
    });
  } catch (err) {
    console.error("[search/suggestions]", err);
    return NextResponse.json({ users: [] }, { status: 500 });
  }
}
