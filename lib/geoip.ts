export type GeoDetails = {
  country: string | null;     // نام کشور (مثلاً "Germany")
  countryCode: string | null; // کد ایزوی ۲ حرفی (مثلاً "DE") مطابق VarChar(2)
  city: string | null;
  location: string | null;    // رشته نمایشی مثل "Berlin, Germany"
  isLocal: boolean;
};

const geoCache = new Map<string, { data: GeoDetails; expiresAt: number }>();
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function isPrivateOrLocalIp(ip: string): boolean {
  const normalized = ip.replace(/^::ffff:/, "").trim().toLowerCase();
  return (
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "localhost" ||
    normalized === "unknown" ||
    normalized.startsWith("10.") ||
    normalized.startsWith("192.168.") ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe80:") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(normalized)
  );
}

export async function getGeoDetailsFromIp(ip?: string): Promise<GeoDetails> {
  if (!ip || isPrivateOrLocalIp(ip)) {
    return {
      country: null,
      countryCode: null,
      city: null,
      location: ip ? "Local Network" : null,
      isLocal: true,
    };
  }

  const cached = geoCache.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    const res = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,city`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);

    if (!res.ok) {
      return { country: null, countryCode: null, city: null, location: null, isLocal: false };
    }

    const json = (await res.json()) as {
      status?: string;
      country?: string;
      countryCode?: string;
      city?: string;
    };

    if (json.status !== "success") {
      return { country: null, countryCode: null, city: null, location: null, isLocal: false };
    }

    const country = json.country?.trim() || null;
    const rawCode = json.countryCode?.trim().toUpperCase();
    const countryCode = rawCode && /^[A-Z]{2}$/.test(rawCode) ? rawCode : null;
    const city = json.city?.trim() || null;
    const location = [city, country].filter(Boolean).join(", ") || null;

    const details: GeoDetails = {
      country,
      countryCode,
      city,
      location,
      isLocal: false,
    };

    geoCache.set(ip, { data: details, expiresAt: Date.now() + CACHE_TTL_MS });
    return details;
  } catch {
    return { country: null, countryCode: null, city: null, location: null, isLocal: false };
  }
}

export async function getLocationFromIp(ip?: string): Promise<string | null> {
  const geo = await getGeoDetailsFromIp(ip);
  return geo.location;
}
