// lib/geoip.ts
import geoip from "geoip-lite";

export function getLocationFromIp(ip: string | null | undefined): string | null {
  if (!ip) return null;

  // اگر روی لوکال‌هاست باشی لوکیشن ندارد
  if (ip === "::1" || ip === "127.0.0.1" || ip.startsWith("192.168.") || ip.startsWith("10.")) {
    return "Localhost";
  }

  // اگر چند IP با کاما جدا شده باشند (مثلاً از x-forwarded-for) اولین IP کلاینت را می‌گیریم
  const clientIp = ip.split(",")[0].trim();

  const geo = geoip.lookup(clientIp);
  if (!geo) return null;

  const parts = [geo.city, geo.country].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}
