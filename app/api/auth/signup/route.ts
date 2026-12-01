import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { createSession, setSessionCookie } from "@/lib/session";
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

const signupSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      USERNAME_REGEX,
      "Username must be 3-20 characters (letters, numbers, underscore only)."
    ),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Invalid email address."),
  fullName: z
    .string()
    .trim()
    .min(1, "Full name is required.")
    .max(50),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(72, "Password must be at most 72 characters."),
  locale: z.enum(SUPPORTED_LOCALES),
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
    { error: "Registration is temporarily unavailable. Try again later." },
    { status: 503 }
  );
}

export async function POST(req: Request) {
  const ip = getClientIp(req);

  if (!ip) {
    console.error(
      "Signup rejected: trusted client IP header is missing or invalid."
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
      { status: 400 }
    );
  }

  const { username, email, fullName, password, locale } = parsed.data;

  try {
    const emailResult = await signupEmailRateLimit.limit(
      hashRateLimitKey(email)
    );

    if (!emailResult.success) {
      return tooManyAttempts(emailResult.reset);
    }
  } catch (error) {
    console.error("Signup email rate limit unavailable:", error);
    return rateLimitUnavailable();
  }

  const existingUser = await prisma.user.findFirst({
    where: { OR: [{ username }, { email }] },
  });

  if (existingUser) {
    const field = existingUser.username === username ? "Username" : "Email";

    return NextResponse.json(
      { error: `${field} already exists.` },
      { status: 409 }
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);

  let user;

  try {
    user = await prisma.user.create({
      data: { username, email, fullName, passwordHash },
    });
  } catch (error) {
    // بررسی قبلی به‌تنهایی جلوی ثبت‌نام هم‌زمان با username/email یکسان
    // را نمی‌گیرد؛ محدودیت یکتایی دیتابیس باید منبع نهایی حقیقت باشد.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Username or email already exists." },
        { status: 409 }
      );
    }

    throw error;
  }

  const { session, token } = await createSession(user.id, false);
  await setSessionCookie(session.id, token, user.id, false);

  return NextResponse.json(
    {
      user: toSafeUser(user),
      redirectTo: `/${locale}/${user.username}`,
    },
    { status: 201 }
  );
}
