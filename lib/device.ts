//lib\device.ts
export type DeviceDetails = {
  browser: string;
  os: string;
  deviceLabel: string;
};

export function parseDeviceDetails(ua?: string): DeviceDetails {
  if (!ua) {
    return { browser: "Unknown", os: "Unknown", deviceLabel: "Unknown Device" };
  }

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";

  let os = "Unknown OS";
  if (/Windows NT/i.test(ua)) os = "Windows";
  else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Mac OS X/i.test(ua)) os = "macOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Linux/i.test(ua)) os = "Linux";

  return {
    browser,
    os,
    deviceLabel: `${browser} on ${os}`,
  };
}

export function parseDevice(ua?: string): string {
  return parseDeviceDetails(ua).deviceLabel;
}
