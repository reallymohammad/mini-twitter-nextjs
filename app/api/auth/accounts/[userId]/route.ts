import { NextResponse } from "next/server";
import { removeAccountSession, getSessionCookiePayload } from "@/lib/session";

export async function DELETE(
  _: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const { userId } = await params;

  const payload = await getSessionCookiePayload();
  if (payload) {
    const targetAccount = payload.accounts.find((a) => a.userId === userId);
    if (targetAccount) {
      await removeAccountSession(targetAccount.sessionId);
    }
  }

  return NextResponse.json({ success: true });
}
