//lib\auth\security.ts
import { createHash } from "crypto";
import { AuthEventType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { GeoDetails } from "@/lib/geoip";
import type { DeviceDetails } from "@/lib/device";

export function computeDeviceFingerprint(
  ua?: string,
  deviceDetails?: DeviceDetails
): string {
  const details = deviceDetails ?? {
    browser: "Unknown",
    os: "Unknown",
    deviceLabel: "Unknown Device",
  };

  const raw = `${details.browser}|${details.os}|${ua ?? ""}`;

  return createHash("sha256").update(raw).digest("hex");
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export async function processLoginSecurity(params: {
  userId: string;
  sessionId: string;
  ip?: string;
  ua?: string;
  uaHash?: string;
  deviceId: string;
  deviceDetails: DeviceDetails;
  geo: GeoDetails;
}) {
  const { userId, sessionId, ip, uaHash, deviceId, deviceDetails, geo } =
    params;

  const now = new Date();

  let isNewDevice = false;
  let isNewCountry = false;

  // ۱. ثبت دستگاه شناخته‌شده
  const existingDevice = await prisma.knownDevice.findUnique({
    where: {
      userId_deviceFingerprint: {
        userId,
        deviceFingerprint: deviceId,
      },
    },
  });

  if (existingDevice) {
    await prisma.knownDevice.update({
      where: { id: existingDevice.id },
      data: {
        lastSeenAt: now,
        deviceLabel: deviceDetails.deviceLabel,
      },
    });
  } else {
    try {
      await prisma.knownDevice.create({
        data: {
          userId,
          deviceFingerprint: deviceId,
          deviceLabel: deviceDetails.deviceLabel,
          firstSeenAt: now,
          lastSeenAt: now,
        },
      });

      isNewDevice = true;
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }

      // درخواست هم‌زمان ممکن است دستگاه را زودتر ثبت کرده باشد.
      await prisma.knownDevice
        .update({
          where: {
            userId_deviceFingerprint: {
              userId,
              deviceFingerprint: deviceId,
            },
          },
          data: { lastSeenAt: now },
        })
        .catch(() => null);
    }
  }

  // ۲. ثبت کشور شناخته‌شده؛ IP محلی یا کشور نامشخص نادیده گرفته می‌شود.
  const countryCode = !geo.isLocal ? geo.countryCode : null;

  if (countryCode) {
    const existingCountry = await prisma.knownCountry.findUnique({
      where: {
        userId_countryCode: {
          userId,
          countryCode,
        },
      },
    });

    if (existingCountry) {
      await prisma.knownCountry.update({
        where: { id: existingCountry.id },
        data: { lastSeenAt: now },
      });
    } else {
      try {
        await prisma.knownCountry.create({
          data: {
            userId,
            countryCode,
            firstSeenAt: now,
            lastSeenAt: now,
          },
        });

        isNewCountry = true;
      } catch (error) {
        if (!isUniqueConstraintError(error)) {
          throw error;
        }

        // درخواست هم‌زمان ممکن است کشور را زودتر ثبت کرده باشد.
        await prisma.knownCountry
          .update({
            where: {
              userId_countryCode: {
                userId,
                countryCode,
              },
            },
            data: { lastSeenAt: now },
          })
          .catch(() => null);
      }
    }
  }

  // ۳. تنظیمات اعلان ورود
  const securitySettings =
    await prisma.userSecuritySettings.findUnique({
      where: { userId },
      select: { loginAlerts: true },
    });

  const alertsEnabled = securitySettings?.loginAlerts ?? true;

  // ۴. رویداد دستگاه جدید؛ نام دقیق مطابق schema.prisma
  if (isNewDevice) {
    await prisma.authEvent
      .create({
        data: {
          type: AuthEventType.NEW_DEVICE,
          userId,
          sessionId,
          ip,
          country: geo.countryCode,
          uaHash,
          deviceId,
          meta: {
            deviceLabel: deviceDetails.deviceLabel,
            location: geo.location,
            alertsEnabled,
          },
        },
      })
      .catch((error: unknown) => {
        console.error("Failed to record new device auth event:", error);
      });
  }

  // ۵. رویداد کشور جدید؛ نام دقیق مطابق schema.prisma
  if (isNewCountry && countryCode) {
    await prisma.authEvent
      .create({
        data: {
          type: AuthEventType.NEW_COUNTRY,
          userId,
          sessionId,
          ip,
          country: countryCode,
          uaHash,
          deviceId,
          meta: {
            country: geo.country,
            countryCode,
            location: geo.location,
            alertsEnabled,
          },
        },
      })
      .catch((error: unknown) => {
        console.error("Failed to record new country auth event:", error);
      });
  }

  return {
    isNewDevice,
    isNewCountry,
    alertsEnabled,
  };
}
