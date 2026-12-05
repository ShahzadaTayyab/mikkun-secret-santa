// Works out device, OS and browser from the user agent, on the phone, so the organizer
// can see "iPhone, iOS 18.1, LINE 14.2" next to a login or an error. In-app browsers
// (LINE, Instagram, Facebook...) are named, because they're where things break.
// The result goes to the server in one header (see supabase.ts). No IP, ever.
import { storage } from "./storage";

export type ClientInfo = { device: string; os: string; browser: string };

const IN_APP: [RegExp, string][] = [
  [/\bLine\/([\d.]+)/i, "LINE"],
  [/\bInstagram ([\d.]+)/i, "Instagram"],
  [/\bFBAN\/Messenger|\bMessengerForiOS|\bFB_IAB\/MESSENGER/i, "Messenger"],
  [/\bFBAV\/([\d.]+)|\bFBAN\/|\bFB_IAB\//i, "Facebook"],
  [/\bMicroMessenger\/([\d.]+)/i, "WeChat"],
  [/\bmusical_ly|\bBytedanceWebview|\bTikTok/i, "TikTok"],
  [/\bTwitter(?:Android)?\b/i, "X (Twitter)"],
  [/\bSlack\/([\d.]+)/i, "Slack"],
  [/\bTeams\/([\d.]+)/i, "Teams"],
  [/\bKAKAOTALK ([\d.]+)/i, "KakaoTalk"],
  [/\bGSA\/([\d.]+)/i, "Google app"],
];

const BROWSERS: [RegExp, string][] = [
  [/\bEdg(?:A|iOS)?\/([\d.]+)/, "Edge"],
  [/\bOPR\/([\d.]+)/, "Opera"],
  [/\bSamsungBrowser\/([\d.]+)/, "Samsung Internet"],
  [/\b(?:Firefox|FxiOS)\/([\d.]+)/, "Firefox"],
  [/\bCriOS\/([\d.]+)/, "Chrome"],
  [/\bChrome\/([\d.]+)/, "Chrome"],
  [/\bVersion\/([\d.]+).*Safari\//, "Safari"],
];

const major = (v: string | undefined) => (v ? v.split(".").slice(0, 2).join(".") : "");

export function parseUserAgent(ua: string, touchPoints = 0): ClientInfo {
  let device = "Unknown";
  let os = "Unknown";
  let m: RegExpMatchArray | null;

  if ((m = ua.match(/\b(iPhone|iPad|iPod)\b.*? OS ([\d_]+)/))) {
    device = m[1];
    os = "iOS " + major(m[2].replace(/_/g, "."));
  } else if ((m = ua.match(/\bAndroid ([\d.]+)/))) {
    device = /\bMobile\b/.test(ua) ? "Android phone" : "Android tablet";
    os = "Android " + major(m[1]);
  } else if ((m = ua.match(/\bMac OS X ([\d_.]+)/))) {
    // iPads ask for the desktop site and say "Macintosh". Touch gives them away.
    device = touchPoints > 1 ? "iPad" : "Mac";
    os = touchPoints > 1 ? "iPadOS" : "macOS " + major(m[1].replace(/_/g, "."));
  } else if ((m = ua.match(/\bWindows NT ([\d.]+)/))) {
    device = "Windows PC";
    os = "Windows " + ({ "10.0": "10/11", "6.3": "8.1", "6.1": "7" }[m[1]] ?? m[1]);
  } else if (/\bCrOS\b/.test(ua)) {
    device = "Chromebook";
    os = "ChromeOS";
  } else if (/\bLinux\b/.test(ua)) {
    device = "Linux PC";
    os = "Linux";
  }

  let browser = "Unknown";
  for (const [re, name] of IN_APP) {
    if ((m = ua.match(re))) {
      browser = `${name} ${major(m[1])}`.trim() + " (in-app)";
      break;
    }
  }
  if (browser === "Unknown") {
    for (const [re, name] of BROWSERS) {
      if ((m = ua.match(re))) {
        browser = `${name} ${major(m[1])}`.trim();
        break;
      }
    }
    if (browser === "Unknown" && /\bAppleWebKit\b/.test(ua) && /\b(iPhone|iPad|iPod)\b/.test(ua)) browser = "iOS web view (in-app)";
    if (/; wv\)/.test(ua) && !browser.includes("in-app")) browser = "Android web view (in-app)";
  }
  return { device, os, browser };
}

let cached: ClientInfo | null = null;
export function clientInfo(): ClientInfo {
  if (!cached) {
    try {
      cached = parseUserAgent(navigator.userAgent, navigator.maxTouchPoints ?? 0);
    } catch {
      cached = { device: "Unknown", os: "Unknown", browser: "Unknown" };
    }
  }
  return cached;
}

/** A random id for this phone (not tied to anything else). Used to rate-limit error reports. */
export function deviceId(): string {
  let id = storage.device();
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
    storage.setDevice(id);
  }
  return id;
}

/** True inside LINE, Instagram and other in-app browsers (they can't add to home screen). */
export function isInAppBrowser(): boolean {
  const b = clientInfo().browser;
  return IN_APP.some(([, name]) => b.startsWith(name));
}
