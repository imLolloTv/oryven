export type SessionDeviceType = "mobile" | "tablet" | "desktop" | "unknown";

export interface SessionDeviceInfo {
  type: SessionDeviceType;
  browser: string | null;
  os: string | null;
  label: string;
}

function detectBrowser(ua: string): string | null {
  if (/EdgA?|EdgiOS/i.test(ua)) return "Edge";
  if (/OPR\/|Opera/i.test(ua)) return "Opera";
  if (/SamsungBrowser\//i.test(ua)) return "Samsung Internet";
  if (/Firefox\/|FxiOS/i.test(ua)) return "Firefox";
  if (/CriOS\/|Chrome\//i.test(ua) && !/Chromium\//i.test(ua)) return "Chrome";
  if (/Chromium\//i.test(ua)) return "Chromium";
  if (/Safari\//i.test(ua) && !/Chrome\/|CriOS\/|Chromium\//i.test(ua)) return "Safari";
  return null;
}

function detectOs(ua: string): string | null {
  if (/iPhone|iPod/i.test(ua)) return "iOS";
  if (/iPad/i.test(ua)) return "iPadOS";
  if (/Android/i.test(ua)) return "Android";
  if (/Windows NT|Win64|WOW64/i.test(ua)) return "Windows";
  if (/CrOS/i.test(ua)) return "ChromeOS";
  if (/Macintosh|Mac OS X/i.test(ua)) return "macOS";
  if (/Linux|X11/i.test(ua)) return "Linux";
  return null;
}

export function detectSessionDevice(userAgent: string | null | undefined): SessionDeviceInfo {
  const ua = userAgent?.trim() ?? "";
  if (!ua) {
    return {
      type: "unknown",
      browser: null,
      os: null,
      label: "Unknown device",
    };
  }

  const browser = detectBrowser(ua);
  const os = detectOs(ua);

  let type: SessionDeviceType = "unknown";

  if (
    /iPad|Tablet|PlayBook|Silk|Kindle/i.test(ua) ||
    (/Android/i.test(ua) && !/Mobile/i.test(ua))
  ) {
    type = "tablet";
  } else if (
    /iPhone|iPod|Windows Phone|BlackBerry|BB10|Opera Mini|IEMobile/i.test(ua) ||
    (/Android/i.test(ua) && /Mobile/i.test(ua)) ||
    (/Mobile/i.test(ua) && !/Macintosh|Windows NT|X11/i.test(ua))
  ) {
    type = "mobile";
  } else if (/Windows NT|Macintosh|Mac OS X|Linux|X11|CrOS/i.test(ua)) {
    type = "desktop";
  }

  let label: string;
  if (browser && os) {
    label = `${browser} on ${os}`;
  } else if (browser) {
    label = browser;
  } else if (os) {
    label = os;
  } else {
    label = ua.length > 64 ? `${ua.slice(0, 61)}…` : ua;
  }

  return { type, browser, os, label };
}

/**
 * Detects constrained hardware or user data/motion saving preferences (#141)
 * so heavy blur effects and non-essential animations downgrade automatically.
 */
export function isLowPowerDevice(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    return true;
  }
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  if (nav.connection?.saveData) {
    return true;
  }
  if (
    typeof nav.hardwareConcurrency === "number" &&
    nav.hardwareConcurrency > 0 &&
    nav.hardwareConcurrency <= 2
  ) {
    return true;
  }
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory > 0 && nav.deviceMemory <= 2) {
    return true;
  }
  return false;
}
