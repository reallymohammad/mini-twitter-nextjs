//app\api\auth\signin\route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";

import { prisma } from "@/lib/prisma";
import {
  activateSlotCredentials,
  assignDeviceAccountSlot,
  clearAllInstallationCookies,
  clearInstallationProof,
  clearSessionTokenForSlot,
  createInstallation,
  createSession,
  FamilyRevocationLockError,
  resolveActiveSession,
  revokeSessionAfterCookieFailure,
  SessionInfrastructureError,
  setInstallationProof,
} from "@/lib/session";
import {
  getClientIp,
  getRetryAfterSeconds,
  hashRateLimitKey,
  signinAccountRateLimit,
  signinIpRateLimit,
} from "@/lib/rateLimit";
import { toSafeUser } from "@/lib/auth/serialize-user";

const SUPPORTED_LOCALES = ["fa", "ar", "en"] as const;

const DUMMY_BCRYPT_HASH =
  "$2a$12$e80yq9X1K6eA.yJ42sR9c.n5j74jVre/r0wR8Z83b5F7X/zHwU.2e";

const signinSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "Username or email is required.")
    .max(254),
  password: z.string().min(1, "Password is required."),
  remember: z.boolean().optional().default(false),
  locale: z.enum(SUPPORTED_LOCALES),
  mode: z.enum(["new", "add"]).optional().default("new"),
});

function tooManyAttempts(reset: number) {
  const retryAfter = getRetryAfterSeconds(reset);

  return NextResponse.json(
    { error: "Too many attempts. Try again later." },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfter) },
    },
  );
}

function rateLimitUnavailable() {
  return NextResponse.json(
    {
      error: "Authentication is temporarily unavailable. Try again later.",
    },
    { status: 503 },
  );
}

function sessionErrorResponse(error: unknown) {
  if (error instanceof FamilyRevocationLockError) {
    console.error("Signin family lock error:", error);

    return NextResponse.json(
      { error: "Authentication is temporarily unavailable. Try again." },
      {
        status: 503,
        headers: { "Retry-After": "2" },
      },
    );
  }

  if (error instanceof SessionInfrastructureError) {
    console.error("Signin session infrastructure error:", error);

    if (error.code === "ACCOUNT_LIMIT_REACHED") {
      return NextResponse.json(
        { error: "This device has reached its account limit." },
        { status: 409 },
      );
    }

    return NextResponse.json(
      { error: "Unable to create a session right now." },
      { status: 503 },
    );
  }

  console.error("Signin session creation failed:", error);

  return NextResponse.json(
    { error: "Sign in failed. Please try again." },
    { status: 500 },
  );
}

export async function POST(req: Request) {
  const ip = getClientIp(req);

  if (!ip) {
    console.error(
      "Signin rejected: trusted client IP header is missing or invalid.",
    );
    return rateLimitUnavailable();
  }

  try {
    const ipResult = await signinIpRateLimit.limit(ip);

    if (!ipResult.success) {
      return tooManyAttempts(ipResult.reset);
    }
  } catch (error) {
    console.error("Signin IP rate limit unavailable:", error);
    return rateLimitUnavailable();
  }

  const body = await req.json().catch(() => null);
  const parsed = signinSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input." },
      { status: 400 },
    );
  }

  const { identifier, password, remember, locale, mode } = parsed.data;
  const normalizedIdentifier = identifier.toLowerCase();

  const matchedUser = await prisma.user.findFirst({
    where: {
      OR: [
        { username: normalizedIdentifier },
        { email: normalizedIdentifier },
      ],
    },
    select: {
      id: true,
      username: true,
      fullName: true,
      email: true,
      passwordHash: true,
      avatarUrl: true,
      coverImageUrl: true,
      bio: true,
      birthDate: true,
      location: true,
      website: true,
      isPrivate: true,
      badge: true,
      role: true,
      postsCount: true,
      followersCount: true,
      followingCount: true,
      createdAt: true,
      deletedAt: true,
    },
  });

  const accountKey = hashRateLimitKey(
    matchedUser
      ? `user:${matchedUser.id}`
      : `identifier:${normalizedIdentifier}`,
  );

  try {
    const accountResult = await signinAccountRateLimit.limit(
      accountKey,
    );

    if (!accountResult.success) {
      return tooManyAttempts(accountResult.reset);
    }
  } catch (error) {
    console.error("Signin account rate limit unavailable:", error);
    return rateLimitUnavailable();
  }

  if (
    !matchedUser ||
    !matchedUser.passwordHash ||
    matchedUser.deletedAt !== null
  ) {
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);

    return NextResponse.json(
      { error: "Invalid credentials." },
      { status: 401 },
    );
  }

  const passwordMatches = await bcrypt.compare(
    password,
    matchedUser.passwordHash,
  );

  if (!passwordMatches) {
    return NextResponse.json(
      { error: "Invalid credentials." },
      { status: 401 },
    );
  }

  try {
    let installationId: string;
    let installationProof: string | null = null;

    if (mode === "add") {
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
          { error: "Sign in to an existing account before adding another." },
          { status: 401 },
        );
      }

      installationId = auth.session.installationId;
    } else {
      await clearAllInstallationCookies();

      const createdInstallation = await createInstallation();

      installationId = createdInstallation.installation.id;
      installationProof = createdInstallation.proof;
    }

    const { deviceAccount } = await assignDeviceAccountSlot(
      installationId,
      matchedUser.id,
    );

    const { session, token } = await createSession({
      userId: matchedUser.id,
      installationId,
      deviceAccountId: deviceAccount.id,
      remember,
    });

    try {
  if (installationProof) {
    await setInstallationProof(installationProof);
  }

  await activateSlotCredentials(
    deviceAccount.slot,
    token,
    {
      remember,
      absoluteExpiresAt: session.absoluteExpiresAt,
    },
  );
} catch (deliveryError) {
  // Clear only the newly assigned slot token.
  // Do not clear the active-slot pointer:
  // mode="add" must preserve the previously active account.
  try {
    await clearSessionTokenForSlot(deviceAccount.slot);
  } catch (cookieCleanupError) {
    console.error(
      "Failed to clear slot cookie after signin delivery failure:",
      cookieCleanupError,
    );
  }

  // A new installation proof is created only in mode="new".
  if (installationProof) {
    try {
      await clearInstallationProof();
    } catch (cookieCleanupError) {
      console.error(
        "Failed to clear installation proof after signin delivery failure:",
        cookieCleanupError,
      );
    }
  }

  // Revoke exactly the Session created by this signin request.
  try {
    await revokeSessionAfterCookieFailure({
      sessionId: session.id,
      userId: matchedUser.id,
      installationId,
      deviceAccountId: deviceAccount.id,
    });
  } catch (cleanupError) {
    console.error(
      "Failed to revoke Session after signin cookie delivery failure:",
      cleanupError,
    );
  }

  console.error("Signin cookie delivery failed:", deliveryError);

  return NextResponse.json(
    {
      error: "Authentication is temporarily unavailable. Try again.",
    },
    {
      status: 503,
      headers: {
        "Retry-After": "2",
      },
    },
  );
}

   return NextResponse.json(
  {
    user: toSafeUser(matchedUser),
redirectTo: `/${locale}/a/${deviceAccount.id}/profile/${matchedUser.username}`,
  },
  {
    status: 200,
    headers: {
      "Cache-Control": "private, no-store",
    },
  },
);
  } catch (error) {
    return sessionErrorResponse(error);
  }
}