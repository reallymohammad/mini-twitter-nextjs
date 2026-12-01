import { NextRequest, NextResponse } from "next/server";
import { searchPostsTop, searchUsers } from "@/lib/search/query";

export async function GET(req: NextRequest) {
  // جلوگیری از افشای داده‌ها یا دسترسی عمومی به روت تستی در محیط پروداکشن
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not Found" }, { status: 404 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || "a";

  try {
    const [posts, users] = await Promise.all([
      searchPostsTop({ query: q, viewerId: null }),
      searchUsers({ query: q, viewerId: null }),
    ]);

    return NextResponse.json({ posts, users });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
