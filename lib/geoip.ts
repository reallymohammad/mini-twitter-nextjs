// lib/geoip.ts

// یک کش ساده در حافظه تا برای یک IP درخواست تکراری ارسال نشود
const ipCache = new Map<string, string | null>();

/**
 * تبدیل IP به کشور و شهر به صورت async، بدون ارور باندلر و فایل‌های باینری
 */
export async function getLocationFromIp(
  ip: string | null | undefined
): Promise<string | null> {
  if (!ip) return null;

  const clientIp = ip.split(",")[0].trim();

  // کنترل لوکال‌هاست و رنج‌های خصوصی شبکه
  if (
    clientIp === "::1" ||
    clientIp === "127.0.0.1" ||
    clientIp.startsWith("192.168.") ||
    clientIp.startsWith("10.") ||
    clientIp.startsWith("172.16.")
  ) {
    return "Localhost";
  }

  // بررسی کش حافظه
  if (ipCache.has(clientIp)) {
    return ipCache.get(clientIp) ?? null;
  }

  try {
    // فراخوانی سرویس رایگان و سریع IP Lookup با فچ Next.js و کش طولانی‌مدت (یک روز)
    const res = await fetch(
      `http://ip-api.com/json/${clientIp}?fields=status,country,city`,
      {
        next: { revalidate: 86400 }, // کش کردن به مدت ۲۴ ساعت
        signal: AbortSignal.timeout(2000), // حداکثر تاخیر ۲ ثانیه تا صفحه معطل نشود
      }
    );

    if (!res.ok) {
      ipCache.set(clientIp, null);
      return null;
    }

    const data = (await res.json()) as {
      status?: string;
      country?: string;
      city?: string;
    };

    if (data.status === "success") {
      const parts = [data.city, data.country].filter(Boolean);
      const result = parts.length > 0 ? parts.join(", ") : null;
      ipCache.set(clientIp, result);
      return result;
    }

    ipCache.set(clientIp, null);
    return null;
  } catch {
    return null;
  }
}
// به lib/geoip.ts اضافه شود:

export interface GeoLocationDetails {
  country: string | null;
  city: string | null;
  formatted: string | null;
}

export async function getGeoDetailsFromIp(
  ip: string | null | undefined
): Promise<GeoLocationDetails> {
  if (!ip) {
    return { country: null, city: null, formatted: null };
  }

  const clientIp = ip.split(",")[0].trim();
  if (
    clientIp === "::1" ||
    clientIp === "127.0.0.1" ||
    clientIp.startsWith("192.168.") ||
    clientIp.startsWith("10.") ||
    clientIp.startsWith("172.16.")
  ) {
    return { country: "Local", city: "Localhost", formatted: "Localhost" };
  }

  try {
    const res = await fetch(
      `http://ip-api.com/json/${clientIp}?fields=status,country,city`,
      {
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(2000),
      }
    );

    if (!res.ok) return { country: null, city: null, formatted: null };
    const data = (await res.json()) as { status?: string; country?: string; city?: string };

    if (data.status === "success") {
      const country = data.country ?? null;
      const city = data.city ?? null;
      const formatted = [city, country].filter(Boolean).join(", ") || null;
      return { country, city, formatted };
    }
    return { country: null, city: null, formatted: null };
  } catch {
    return { country: null, city: null, formatted: null };
  }
}
