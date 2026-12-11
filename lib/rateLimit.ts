import { createHash } from "node:crypto";
import { extractTrustedIp } from "@/lib/clientIp";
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


export function getClientIp(req: Request): string | null {
  return extractTrustedIp(req.headers);
}


/** شناسهٔ حساب/ایمیل را به‌صورت متن خوانا در کلیدهای Redis ذخیره نکن. */
export function hashRateLimitKey(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function getRetryAfterSeconds(reset: number): number {
  return Math.max(1, Math.ceil((reset - Date.now()) / 1000));
}
export const removeLoggedOutAccountIpRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, "15 m"),
  prefix: "auth:remove-logged-out-account:ip",
});

export const removeLoggedOutAccountRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, "15 m"),
  prefix: "auth:remove-logged-out-account:account",
});

// تأیید رمز برای لغو نشست‌ها از یک IP
export const sessionPasswordIpRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, "15 m"),
  prefix: "auth:session-password:ip",
});

// تأیید رمز برای یک حساب، مستقل از IP
export const sessionPasswordAccountRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, "15 m"),
  prefix: "auth:session-password:account",
});