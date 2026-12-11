//app\api\auth\signup\route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";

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
  listInstallationAccounts,
  resolveActiveSession,
  revokeSessionAfterCookieFailure,
  SessionInfrastructureError,
  setInstallationProof,
} from "@/lib/session";
import {
  getClientIp,
  getRetryAfterSeconds,
  hashRateLimitKey,
  signupEmailRateLimit,
  signupIpRateLimit,
} from "@/lib/rateLimit";
import { toSafeUser } from "@/lib/auth/serialize-user";

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
const SUPPORTED_LOCALES = ["fa", "ar", "en"] as const;

const signupSchema = z
  .object({
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        USERNAME_REGEX,
        "Username must be 3-20 characters (letters, numbers, underscore only).",
      ),
    email: z.string().trim().toLowerCase().email("Invalid email address."),
    fullName: z.string().trim().min(1, "Full name is required.").max(50),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(72, "Password must be at most 72 characters."),
    confirmPassword: z.string(),
    locale: z.enum(SUPPORTED_LOCALES),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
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
      error: "Registration is temporarily unavailable. Try again later.",
    },
    { status: 503 },
  );
}

function sessionErrorResponse(error: unknown) {
  if (error instanceof FamilyRevocationLockError) {
    console.error("Signup family lock error:", error);

    return NextResponse.json(
      { error: "Registration is temporarily unavailable. Try again." },
      {
        status: 503,
        headers: { "Retry-After": "2" },
      },
    );
  }

  if (error instanceof SessionInfrastructureError) {
    console.error("Signup session infrastructure error:", error);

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

  console.error("Signup session creation failed:", error);

  return NextResponse.json(
    { error: "Registration failed. Please try again." },
    { status: 500 },
  );
}

export async function POST(req: Request) {
  const ip = getClientIp(req);

  if (!ip) {
    console.error(
      "Signup rejected: trusted client IP header is missing or invalid.",
    );
    return rateLimitUnavailable();
  }

  try {
    const ipResult = await signupIpRateLimit.limit(ip);

    if (!ipResult.success) {
      return tooManyAttempts(ipResult.reset);
    }
  } catch (error) {
    console.error("Signup IP rate limit unavailable:", error);
    return rateLimitUnavailable();
  }

  const body = await req.json().catch(() => null);
  const parsed = signupSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input." },
      { status: 400 },
    );
  }

  const {
    username,
    email,
    fullName,
    password,
    locale,
  } = parsed.data;

  try {
    const emailResult = await signupEmailRateLimit.limit(
      hashRateLimitKey(email),
    );

    if (!emailResult.success) {
      return tooManyAttempts(emailResult.reset);
    }
  } catch (error) {
    console.error("Signup email rate limit unavailable:", error);
    return rateLimitUnavailable();
  }

  // Resolve the current Installation before creating the User.
  // This also lets us reject a full device before creating an
  // account that cannot be attached to it.
  let existingInstallationId: string | null = null;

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

    if (auth.status === "AUTHENTICATED") {
      existingInstallationId = auth.session.installationId;

      const accounts = await listInstallationAccounts(
        existingInstallationId,
      );

      if (accounts.length >= 5) {
        return NextResponse.json(
          { error: "This device has reached its account limit." },
          { status: 409 },
        );
      }
    }
  } catch (error) {
    if (
      error instanceof FamilyRevocationLockError ||
      error instanceof SessionInfrastructureError
    ) {
      console.error("Signup active session resolution failed:", error);

      return NextResponse.json(
        { error: "Registration is temporarily unavailable." },
        {
          status: 503,
          headers: { "Retry-After": "2" },
        },
      );
    }

    console.error("Signup active session resolution failed:", error);

    return NextResponse.json(
      { error: "Registration is temporarily unavailable." },
      { status: 503 },
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const existingUser = await prisma.user.findFirst({
    where: {
      OR: [{ username }, { email }],
    },
    select: { id: true },
  });

  if (existingUser) {
    return NextResponse.json(
      { error: "Username or email is already taken." },
      { status: 409 },
    );
  }

  let user;

  try {
    user = await prisma.user.create({
      data: {
        username,
        email,
        fullName,
        passwordHash,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Username or email is already taken." },
        { status: 409 },
      );
    }

    throw error;
  }

  try {
    let installationId = existingInstallationId;
    let installationProof: string | null = null;

    if (!installationId) {
      await clearAllInstallationCookies();

      const createdInstallation = await createInstallation();

      installationId = createdInstallation.installation.id;
      installationProof = createdInstallation.proof;
    }

    const { deviceAccount } = await assignDeviceAccountSlot(
      installationId,
      user.id,
    );

    const { session, token } = await createSession({
      userId: user.id,
      installationId,
      deviceAccountId: deviceAccount.id,
      remember: false,
    });

    try {
  if (installationProof) {
    await setInstallationProof(installationProof);
  }

  await activateSlotCredentials(
    deviceAccount.slot,
    token,
    {
      remember: false,
      absoluteExpiresAt: session.absoluteExpiresAt,
    },
  );
} catch (deliveryError) {
  // Clear only the newly assigned slot token.
  // Preserve any previously active account.
  try {
    await clearSessionTokenForSlot(deviceAccount.slot);
  } catch (cookieCleanupError) {
    console.error(
      "Failed to clear slot cookie after signup delivery failure:",
      cookieCleanupError,
    );
  }

  if (installationProof) {
    try {
      await clearInstallationProof();
    } catch (cookieCleanupError) {
      console.error(
        "Failed to clear installation proof after signup delivery failure:",
        cookieCleanupError,
      );
    }
  }

  try {
    await revokeSessionAfterCookieFailure({
      sessionId: session.id,
      userId: user.id,
      installationId,
      deviceAccountId: deviceAccount.id,
    });
  } catch (cleanupError) {
    console.error(
      "Failed to revoke Session after signup cookie delivery failure:",
      cleanupError,
    );
  }

  console.error("Signup cookie delivery failed:", deliveryError);

  return NextResponse.json(
    {
      error:
        "Your account was created, but sign-in could not be completed. Please sign in.",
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
    user: toSafeUser(user),
    redirectTo: `/${locale}/a/${deviceAccount.id}/profile/${user.username}`,
  },
  {
    status: 201,
    headers: {
      "Cache-Control": "private, no-store",
    },
  },
);
  } catch (error) {
    return sessionErrorResponse(error);
  }
}