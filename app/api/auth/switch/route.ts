//app\api\auth\switch\route.ts
import { NextResponse } from "next/server";
import { z } from "zod";

import {
  FamilyRevocationLockError,
  isAccountSlot,
  readActiveSession,
  SessionInfrastructureError,
  switchAccount,
} from "@/lib/session";

const schema = z.object({
  slot: z.string().refine(isAccountSlot, "Invalid account slot."),
});

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input." },
      { status: 400 },
    );
  }

  const { slot } = parsed.data;

  try {
    const switched = await switchAccount(slot);

    if (!switched) {
      return NextResponse.json(
        { error: "Account session not found or expired." },
        { status: 403 },
      );
    }

    const auth = await readActiveSession();

if (auth.status === "INSTALLATION_CONFLICT") {
  return NextResponse.json(
    { error: "Installation conflict." },
    { status: 409 },
  );
}

if (auth.status === "ROTATION_IN_PROGRESS") {
  return NextResponse.json(
    { error: "Session is currently being updated. Try again." },
    {
      status: 503,
      headers: { "Retry-After": "1" },
    },
  );
}

if (
  auth.status === "UNAUTHENTICATED" ||
  auth.status === "REAUTH_REQUIRED"
) {
  return NextResponse.json(
    { error: "Authentication required." },
    { status: 401 },
  );
}

    const deviceAccountId = auth.session.deviceAccountId;

    if (!deviceAccountId || auth.session.slot !== slot) {
      return NextResponse.json(
        { error: "Switched account could not be verified." },
        { status: 503 },
      );
    }

   return NextResponse.json(
  {
    ok: true,
    deviceAccountId,
  },
  {
    headers: {
      "Cache-Control": "private, no-store",
    },
  },
);
  } catch (error) {
    if (
      error instanceof FamilyRevocationLockError ||
      error instanceof SessionInfrastructureError
    ) {
      console.error("Account switch infrastructure error:", error);

      return NextResponse.json(
        { error: "Account switching is temporarily unavailable." },
        {
          status: 503,
          headers: { "Retry-After": "2" },
        },
      );
    }

    console.error("Account switch failed:", error);

return NextResponse.json(
  { error: "Account switching failed unexpectedly." },
  { status: 500 },
);
  }
}