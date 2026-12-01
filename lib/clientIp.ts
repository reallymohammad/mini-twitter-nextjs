import { isIP } from "node:net";

export function extractTrustedIp(headers: Headers): string | null {
  const name = process.env.TRUSTED_CLIENT_IP_HEADER?.trim().toLowerCase();
  if (!name) return null;

  const raw = headers.get(name);
  if (!raw) return null;

  const ip = (name === "x-forwarded-for" ? raw.split(",")[0] : raw).trim();
  return isIP(ip) ? ip : null;
}
