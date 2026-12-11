//app\api\auth\accounts\[userId]\route.ts
import { NextResponse } from "next/server";
import {
  listInstallationAccounts,
  removeDeviceAccount,
  resolveActiveSession,
  SessionInfrastructureError,
  FamilyRevocationLockError,
} from "@/lib/session";

export async function DELETE(
  _: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  const { userId } = await params;

  try {
    const auth = await resolveActiveSession();

    if (auth.status === "INSTALLATION_CONFLICT") {
      return NextResponse.json(
        { error: "Installation conflict. Please sign in again." },
        { status: 409 },
      );
    }

    if (auth.status === "ROTATION_IN_PROGRESS") {
      return NextResponse.json(
        { error: "Session is being updated. Try again." },
        {
          status: 503,
          headers: { "Retry-After": "1" },
        },
      );
    }

    if (auth.status !== "AUTHENTICATED") {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      );
    }

    const accounts = await listInstallationAccounts(
      auth.session.installationId,
    );

    const target = accounts.find(
      (account) => account.userId === userId,
    );

    // Preserve the old endpoint's idempotent success behavior.
    if (!target) {
      return NextResponse.json({ success: true });
    }

   const removed = await removeDeviceAccount(target.slot);

if (!removed) {
  return NextResponse.json(
    { error: "Unable to remove this account. Its session may no longer be valid." },
    { status: 409 },
  );
}

return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof FamilyRevocationLockError) {
      return NextResponse.json(
        { error: "Authentication is temporarily unavailable." },
        {
          status: 503,
          headers: { "Retry-After": "2" },
        },
      );
    }

    if (error instanceof SessionInfrastructureError) {
      console.error("Remove device account failed:", error);

      return NextResponse.json(
        { error: "Unable to remove this account right now." },
        { status: 503 },
      );
    }

    console.error("Remove device account failed:", error);

    return NextResponse.json(
      { error: "Failed to remove account." },
      { status: 500 },
    );
  }
}