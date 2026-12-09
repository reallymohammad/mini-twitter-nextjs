//app\api\auth\me\route.ts
import { NextResponse } from "next/server";
import {
  getCurrentUserById,
  resolveActiveSession,
  rotateActiveSessionIfDue,
  FamilyRevocationLockError,
  SessionInfrastructureError,
} from "@/lib/session";
import { toSafeUser } from "@/lib/auth/serialize-user";

export const dynamic = "force-dynamic";

function jsonNoStore(
  body: unknown,
  init?: ResponseInit,
) {
  const headers = new Headers(init?.headers);

  headers.set("Cache-Control", "private, no-store");

  return NextResponse.json(body, {
    ...init,
    headers,
  });
}

function authErrorResponse(
  status:
    | "UNAUTHENTICATED"
    | "REAUTH_REQUIRED"
    | "ROTATION_IN_PROGRESS"
    | "INSTALLATION_CONFLICT",
) {
  if (status === "INSTALLATION_CONFLICT") {
    return jsonNoStore(
      { user: null, error: "Installation conflict." },
      { status: 409 },
    );
  }

  if (status === "ROTATION_IN_PROGRESS") {
    return jsonNoStore(
      { user: null, error: "Session update in progress." },
      {
        status: 503,
        headers: { "Retry-After": "1" },
      },
    );
  }

  return jsonNoStore(
    { user: null },
    { status: 401 },
  );
}

export async function GET() {
  try {
    const rotation = await rotateActiveSessionIfDue();

    if (rotation.status === "NOT_AUTHENTICATED") {
      return authErrorResponse(rotation.auth.status);
    }

    const auth = await resolveActiveSession();

    if (auth.status !== "AUTHENTICATED") {
      return authErrorResponse(auth.status);
    }

    if (!auth.session.deviceAccountId) {
      return jsonNoStore(
        {
          user: null,
          error: "Active device account is unavailable.",
        },
        { status: 503 },
      );
    }

    const user = await getCurrentUserById(
      auth.session.userId,
    );

    if (!user) {
      return jsonNoStore(
        { user: null },
        { status: 401 },
      );
    }

    return jsonNoStore({
      user: toSafeUser(user),
      sessionId: auth.session.id,
      deviceAccountId: auth.session.deviceAccountId,
      slot: auth.session.slot,
    });
  } catch (error) {
    if (
      error instanceof FamilyRevocationLockError ||
      error instanceof SessionInfrastructureError
    ) {
      console.error(
        "Auth/me session infrastructure error:",
        error,
      );

      return jsonNoStore(
        {
          user: null,
          error: "Authentication is temporarily unavailable.",
        },
        {
          status: 503,
          headers: { "Retry-After": "2" },
        },
      );
    }

    console.error("Auth/me failed:", error);

    return jsonNoStore(
      {
        user: null,
        error: "Authentication failed.",
      },
      { status: 500 },
    );
  }
}