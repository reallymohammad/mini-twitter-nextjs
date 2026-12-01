import { createHash } from "node:crypto";
import { isIP } from "node:net";

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const redis = Redis.fromEnv();

// تلاش برای ورود از یک IP، مستقل از حساب مقصد
export const signinIpRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(15, "15 m"),
  prefix: "auth:signin:ip",
});

// تلاش برای ورود به یک حساب، مستقل از IP
export const signinAccountRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, "15 m"),
  prefix: "auth:signin:account",
});

// ثبت‌نام از یک IP
export const signupIpRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, "15 m"),
  prefix: "auth:signup:ip",
});

// درخواست ثبت‌نام برای یک ایمیل، مستقل از IP
export const signupEmailRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, "15 m"),
  prefix: "auth:signup:email",
});

/**
 * فقط هدری را می‌خواند که در زیرساخت به‌عنوان هدر معتبر IP تنظیم شده است.
 * صرف تنظیم متغیر محیطی کافی نیست: پراکسی/CDN باید هدر ارسالی کاربر را
 * حذف یا بازنویسی کند و دسترسی مستقیم به سرور برنامه محدود باشد.
 */
export function getClientIp(req: Request): string | null {
  const trustedHeader = process.env.TRUSTED_CLIENT_IP_HEADER
    ?.trim()
    .toLowerCase();

  if (!trustedHeader) {
    return null;
  }

  const rawValue = req.headers.get(trustedHeader);

  if (!rawValue) {
    return null;
  }

  // فقط وقتی این هدر در پراکسی بازنویسی می‌شود، اولین عضو XFF معتبر است.
  const ip = (
    trustedHeader === "x-forwarded-for"
      ? rawValue.split(",")[0]
      : rawValue
  ).trim();

  return isIP(ip) ? ip : null;
}

/** شناسهٔ حساب/ایمیل را به‌صورت متن خوانا در کلیدهای Redis ذخیره نکن. */
export function hashRateLimitKey(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function getRetryAfterSeconds(reset: number): number {
  return Math.max(1, Math.ceil((reset - Date.now()) / 1000));
}
