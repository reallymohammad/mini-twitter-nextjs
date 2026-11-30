import { NextResponse } from "next/server";
import { getCurrentUser, getActiveSessionId, rotateActiveSessionIfDue } from "@/lib/session";
import { toSafeUser } from "@/lib/auth/serialize-user";

export const dynamic = "force-dynamic";

export async function GET() {
  // چرخش توکن در صورت فرارسیدن موعد (هر ۶ ساعت یک‌بار به صورت امن)
  await rotateActiveSessionIfDue().catch(() => null);

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
  }

  const activeSessionId = await getActiveSessionId();

  return NextResponse.json(
    {
      user: toSafeUser(user),
      sessionId: activeSessionId ?? null,
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
      },
    }
  );
}
