export function parseDevice(ua: string | null | undefined): string {
  if (!ua) return "Unknown device";

  const isIPad =
    /iPad/i.test(ua) ||
    (/Macintosh/i.test(ua) && /Mobile/i.test(ua));

  const isMobile =
    /Mobile|Android|iPhone|iPod/i.test(ua) || isIPad;

  let os = "Unknown OS";

  if (/Windows NT 10\.0/i.test(ua)) os = "Windows 10/11";
  else if (/Windows NT/i.test(ua)) os = "Windows";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua) || isIPad) os = "iOS/iPadOS";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/CrOS/i.test(ua)) os = "ChromeOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  let browser = "Unknown browser";

  if (/EdgiOS|EdgA|Edg\//i.test(ua)) browser = "Edge";
  else if (/OPiOS|OPR\//i.test(ua)) browser = "Opera";
  else if (/CriOS|Chrome\//i.test(ua)) browser = "Chrome";
  else if (/FxiOS|Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua)) browser = "Safari";

  const deviceType = isIPad
    ? "Tablet"
    : isMobile
      ? "Mobile"
      : "Desktop";

  return `${browser} on ${os} (${deviceType})`;
}
// به انتهای lib/device.ts اضافه شود:

export interface ParsedDeviceInfo {
  deviceLabel: string;
  browser: string;
  os: string;
  deviceType: "Desktop" | "Mobile" | "Tablet";
}

export function parseDeviceDetails(ua: string | null | undefined): ParsedDeviceInfo {
  if (!ua) {
    return {
      deviceLabel: "Unknown device",
      browser: "Unknown",
      os: "Unknown",
      deviceType: "Desktop",
    };
  }

  const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua));
  const isMobile = /Mobile|Android|iPhone|iPod/i.test(ua) || isIPad;

  let os = "Unknown OS";
  if (/Windows NT 10\.0/i.test(ua)) os = "Windows 10/11";
  else if (/Windows NT/i.test(ua)) os = "Windows";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua) || isIPad) os = "iOS";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/CrOS/i.test(ua)) os = "ChromeOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  let browser = "Unknown Browser";
  if (/EdgiOS|EdgA|Edg\//i.test(ua)) browser = "Edge";
  else if (/OPiOS|OPR\//i.test(ua)) browser = "Opera";
  else if (/CriOS|Chrome\//i.test(ua)) browser = "Chrome";
  else if (/FxiOS|Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua)) browser = "Safari";

  const deviceType: "Desktop" | "Mobile" | "Tablet" = isIPad
    ? "Tablet"
    : isMobile
      ? "Mobile"
      : "Desktop";

  return {
    deviceLabel: `${browser} on ${os} (${deviceType})`,
    browser,
    os,
    deviceType,
  };
}
