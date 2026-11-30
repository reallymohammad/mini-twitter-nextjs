import { NextResponse } from "next/server";
import { z } from "zod";
import {
  clearAllSessions,
  removeAccountSession,
  getSessionCookiePayload,
} from "@/lib/session";

const signoutSchema = z.object({
  userId: z.string().min(1).optional(),
  sessionId: z.string().min(1).optional(),
});

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const parsed = signoutSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input." },
      { status: 400 }
    );
  }

  const { sessionId, userId } = parsed.data;

  try {
    // ۱. اگر sessionId یا userId مشخص شده باشد، فقط همان اکانت خارج می‌شود
    if (sessionId || userId) {
      let targetSessionId = sessionId;

      // اگر کلاینت فقط userId فرستاده باشد، sessionId متناظر را از کوکی پیدا می‌کنیم
      if (!targetSessionId && userId) {
        const currentPayload = await getSessionCookiePayload();
        const account = currentPayload?.accounts.find((a) => a.userId === userId);
        targetSessionId = account?.sessionId;
      }

      if (targetSessionId) {
        await removeAccountSession(targetSessionId);
      }

      // وضعیت نشست‌های باقی‌مانده پس از حذف
      const remaining = await getSessionCookiePayload();

      if (remaining && remaining.accounts.length > 0) {
        return NextResponse.json({
          success: true,
          switched: true,
          activeSessionId: remaining.activeSessionId,
        });
      }

      return NextResponse.json({
        success: true,
        switched: false,
        activeSessionId: null,
      });
    }

    // ۲. اگر هیچ پارامتری ارسال نشده باشد، خروج کامل از تمامی اکانت‌ها انجام می‌شود
    await clearAllSessions();
    return NextResponse.json({
      success: true,
      switched: false,
      activeSessionId: null,
    });
  } catch (error) {
    console.error("Signout error:", error);
    return NextResponse.json(
      { error: "Failed to sign out." },
      { status: 500 }
    );
  }
}
