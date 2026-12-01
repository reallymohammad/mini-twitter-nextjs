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

// هش ساختگی برای جلوگیری از بررسی تفاوت زمانی (Timing Attack) در مقایسه پسوردها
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

  // لاگ تستی برای بررسی جعل آی‌پی در ورسل
  console.log("=========================================");
  console.log(">>> DETECTED CLIENT IP IS:", ip);
  console.log("=========================================");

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

  // بررسی وضعیت اکانت (شناسایی جهت مدیریت سهمیه Rate Limit بدون در نظر گرفتن deletedAt)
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
    matchedUser ? `user:${matchedUser.id}` : `identifier:${normalizedIdentifier}`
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

  // اگر اکانت وجود ندارد، گذرواژه ندارد یا Soft-deleted است
  if (!matchedUser || !matchedUser.passwordHash || matchedUser.deletedAt !== null) {
    // مقایسه ساختگی جهت ثابت نگه داشتن زمان پاسخ
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
    return NextResponse.json(
      { error: "Invalid credentials." },
      { status: 401 }
    );
  }

  const passwordMatches = await bcrypt.compare(
    password,
    matchedUser.passwordHash
  );

  if (!passwordMatches) {
    return NextResponse.json(
      { error: "Invalid credentials." },
      { status: 401 }
    );
  }

  const { session, token } = await createSession(matchedUser.id, remember);

  if (mode === "add") {
    await addAccountSession(session.id, token, matchedUser.id, remember);
  } else {
    await setSessionCookie(session.id, token, matchedUser.id, remember);
  }

  return NextResponse.json(
    {
      user: toSafeUser(matchedUser),
      redirectTo: `/${locale}/${matchedUser.username}`,
    },
    { status: 200 }
  );
}
