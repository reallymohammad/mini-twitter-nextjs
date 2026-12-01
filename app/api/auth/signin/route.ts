import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";

import { prisma } from "@/lib/prisma";
import {
  createSession,
  setSessionCookie,
  addAccountSession,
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

const signinSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "Username or email is required.")
    .max(254),
  password: z
    .string()
    .min(1, "Password is required."),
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
    }
  );
}

function rateLimitUnavailable() {
  return NextResponse.json(
    { error: "Authentication is temporarily unavailable. Try again later." },
    { status: 503 }
  );
}

export async function POST(req: Request) {
  const ip = getClientIp(req);

  // بدون IP معتبر، محدودسازی بر اساس IP قابل اتکا نیست.
  if (!ip) {
    console.error(
      "Signin rejected: trusted client IP header is missing or invalid."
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
      { status: 400 }
    );
  }

  const { identifier, password, remember, locale, mode } = parsed.data;
  const normalizedIdentifier = identifier.toLowerCase();

  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { username: normalizedIdentifier },
        { email: normalizedIdentifier },
      ],
    },
  });

  // اگر حساب وجود داشته باشد، username و email همان حساب، سهمیهٔ مشترک دارند.
  // برای شناسه‌های ناشناس نیز کلید پایدار ولی هش‌شده می‌سازیم.
  const accountKey = hashRateLimitKey(
    user ? `user:${user.id}` : `identifier:${normalizedIdentifier}`
  );

  try {
    const accountResult = await signinAccountRateLimit.limit(accountKey);

    if (!accountResult.success) {
      return tooManyAttempts(accountResult.reset);
    }
  } catch (error) {
    console.error("Signin account rate limit unavailable:", error);
    return rateLimitUnavailable();
  }

  if (!user?.passwordHash) {
    return NextResponse.json(
      { error: "Invalid credentials." },
      { status: 401 }
    );
  }

  const passwordMatches = await bcrypt.compare(
    password,
    user.passwordHash
  );

  if (!passwordMatches) {
    return NextResponse.json(
      { error: "Invalid credentials." },
      { status: 401 }
    );
  }

  const { session, token } = await createSession(user.id, remember);

  if (mode === "add") {
    await addAccountSession(session.id, token, user.id, remember);
  } else {
    await setSessionCookie(session.id, token, user.id, remember);
  }

  return NextResponse.json(
    {
      user: toSafeUser(user),
      redirectTo: `/${locale}/${user.username}`,
    },
    { status: 200 }
  );
}
