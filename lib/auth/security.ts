// lib/auth/security.ts
import { prisma } from "@/lib/prisma";
import { AuthEventType } from "@prisma/client";
import { getGeoDetailsFromIp } from "@/lib/geoip";
import { parseDeviceDetails } from "@/lib/device";
import { createHash } from "crypto";

interface SecurityCheckInput {
  userId: string;
  ip: string | undefined;
  userAgent: string | undefined;
  sessionId?: string;
}

export interface SecurityCheckResult {
  isNewDevice: boolean;
  isNewCountry: boolean;
  country: string | null;
  city: string | null;
  deviceLabel: string;
}

export async function processLoginSecurity({
  userId,
  ip,
  userAgent,
  sessionId,
}: SecurityCheckInput): Promise<SecurityCheckResult> {
  const now = new Date();
  const uaHash = userAgent ? createHash("sha256").update(userAgent).digest("hex") : undefined;
  const devDetails = parseDeviceDetails(userAgent);
  const geo = await getGeoDetailsFromIp(ip);

  // اثرانگشت دستگاه بر پایه ترکیب User-Agent و سیستم‌عامل
  const deviceFingerprint = createHash("sha256")
    .update(`${userAgent ?? "unknown"}-${devDetails.os}`)
    .digest("hex");

  // ۱. بررسی دستگاه شناخته‌شده (KnownDevice)
  const existingDevice = await prisma.knownDevice.findFirst({
    where: { userId, deviceFingerprint },
  });

  let isNewDevice = false;
  if (!existingDevice) {
    isNewDevice = true;
    await prisma.knownDevice.create({
      data: {
        userId,
        deviceFingerprint,
        deviceLabel: devDetails.deviceLabel,
        firstSeenAt: now,
        lastSeenAt: now,
      },
    }).catch(() => null);

    await prisma.authEvent.create({
      data: {
        type: AuthEventType.NEW_DEVICE,
        userId,
        sessionId,
        ip,
        uaHash,
        meta: { device: devDetails.deviceLabel },
      },
    }).catch(() => null);
  } else {
    await prisma.knownDevice.update({
      where: { id: existingDevice.id },
      data: { lastSeenAt: now },
    }).catch(() => null);
  }

  // ۲. بررسی کشور شناخته‌شده (KnownCountry)
  let isNewCountry = false;
  if (geo.country) {
    const existingCountry = await prisma.knownCountry.findFirst({
      where: { userId, countryCode: geo.country },
    });

    if (!existingCountry) {
      isNewCountry = true;
      await prisma.knownCountry.create({
        data: {
          userId,
          countryCode: geo.country,
          firstSeenAt: now,
          lastSeenAt: now,
        },
      }).catch(() => null);

      await prisma.authEvent.create({
        data: {
          type: AuthEventType.NEW_COUNTRY,
          userId,
          sessionId,
          ip,
          uaHash,
          meta: { country: geo.country, city: geo.city },
        },
      }).catch(() => null);
    } else {
      await prisma.knownCountry.update({
        where: { id: existingCountry.id },
        data: { lastSeenAt: now },
      }).catch(() => null);
    }
  }

  // ۳. ثبت در SessionHistory
  await prisma.sessionHistory.create({
  data: {
    userId,
    ip: ip ?? "unknown",
    country: geo.country,
    city: geo.city,
    device: devDetails.deviceType,
    browser: devDetails.browser,
    os: devDetails.os,
  },
}).catch(() => null);


  // ۴. بررسی تنظیمات امنیتی کاربر جهت ارسال هشدار (Login Alerts)
  const securitySettings = await prisma.userSecuritySettings.findUnique({
    where: { userId },
    select: { loginAlerts: true },
  });

  if (securitySettings?.loginAlerts && (isNewDevice || isNewCountry)) {
    // در صورت وجود سرویس اعلان یا ایمیل، فراخوانی می‌شود
    // await dispatchSecurityAlert({ userId, isNewDevice, isNewCountry, ... });
  }

  return {
    isNewDevice,
    isNewCountry,
    country: geo.country,
    city: geo.city,
    deviceLabel: devDetails.deviceLabel,
  };
}
