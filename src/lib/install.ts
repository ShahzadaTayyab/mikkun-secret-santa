// "Add to Home Screen". Android/Chrome fires beforeinstallprompt once, early, so it is
// caught here at import time and kept for the popup. iPhone has no such event: the popup
// shows the two taps instead. Registers the no-cache service worker (public/sw.js).
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();

try {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    listeners.forEach((f) => f());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((f) => f());
  });
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    void navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
} catch {
  /* never breaks the app */
}

export const install = {
  canPrompt: () => deferred !== null,
  onChange: (f: () => void) => {
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  },
  /** Shows Android's install dialog. True if they accepted. */
  prompt: async () => {
    if (!deferred) return false;
    const e = deferred;
    deferred = null;
    try {
      await e.prompt();
      return (await e.userChoice).outcome === "accepted";
    } catch {
      return false;
    }
  },
};

export function isStandalone(): boolean {
  try {
    return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

export function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return ios && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}
