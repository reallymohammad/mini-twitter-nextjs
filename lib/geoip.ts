// lib/geoip.ts

/**
 * تشخیص نام کشور و شهر با متد سبک و کاملاً سازگار با Next.js / Edge / Serverless
 * بدون وابستگی به فایل‌های محلی دیتابیس C++ یا باینری
 */
export function getLocationFromIp(ip: string | null | undefined): string | null {
  if (!ip) return null;

  const clientIp = ip.split(",")[0].trim();

  // کنترل لوکال‌هاست و رنج‌های خصوصی
  if (
    clientIp === "::1" ||
    clientIp === "127.0.0.1" ||
    clientIp.startsWith("192.168.") ||
    clientIp.startsWith("10.") ||
    clientIp.startsWith("172.16.")
  ) {
    return "Localhost";
  }

  return null;
}

/**
 * استخراج لوکیشن از هدرهای پروکسی / هاستینگ (Vercel, Cloudflare, Nginx)
 * این دقیق‌ترین و سریع‌ترین روش در محیط پروداکشن سرورلس است
 */
export function getLocationFromHeaders(headersList: Headers): string | null {
  // 1. هدرهای Vercel / Cloudflare / Reverse Proxy
  const city =
    headersList.get("x-vercel-ip-city") ||
    headersList.get("cf-ipcity");

  const country =
    headersList.get("x-vercel-ip-country") ||
    headersList.get("cf-ipcountry");

  const region =
    headersList.get("x-vercel-ip-country-region") ||
    headersList.get("cf-region");

  if (city && country) {
    try {
      // دیکود کردن کاراکترهای اسکی/یونیکد در هدر شهر (مثل decodeURIComponent)
      return `${decodeURIComponent(city)}, ${country}`;
    } catch {
      return `${city}, ${country}`;
    }
  }

  if (country) {
    return country;
  }

  return null;
}
