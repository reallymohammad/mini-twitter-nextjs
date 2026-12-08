import { headers } from "next/headers";
import { createHash } from "crypto";
import { extractTrustedIp } from "@/lib/clientIp";
import { parseDeviceDetails } from "@/lib/device";
import { computeDeviceFingerprint } from "@/lib/auth/security";

/**
 * استخراج IP هماهنگ با منطق Rate Limit با تکیه بر هدر مورد اعتماد و جلوگیری از جعل IP
 */


export async function getClientContext() {
   const headersList = await headers();
  const ip = extractTrustedIp(headersList) ?? undefined;
  const ua = headersList.get("user-agent") ?? undefined;

  const uaHash = ua
    ? createHash("sha256").update(ua).digest("hex")
    : undefined;

  const deviceDetails = parseDeviceDetails(ua);
  const deviceId = computeDeviceFingerprint(ua, deviceDetails);

  return { ip, ua, uaHash, deviceDetails, deviceId };
}