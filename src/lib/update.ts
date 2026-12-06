// Stale tabs (Dec 6): Safari often restores a tab without reloading it, so someone kept an
// old version (with the old Skip button) hours after an update. This checks the live
// index.html for the main script name; when it changed, the next time the phone comes back
// to the app (or changes screen) it quietly reloads into the new version.
// Never interrupts typing: it waits for the app to be hidden and shown again, or a route change.
let stale = false;

function currentScript(): string | null {
  const s = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]');
  return s ? new URL(s.src, location.href).pathname : null;
}

async function check() {
  try {
    const mine = currentScript();
    if (!mine) return;   // local dev: no built assets
    const res = await fetch("/index.html?v=" + Date.now(), { cache: "no-store" });
    if (!res.ok) return;
    const html = await res.text();
    const live = html.match(/src="([^"]*\/assets\/[^"]+\.js)"/)?.[1];
    if (live && new URL(live, location.href).pathname !== mine) stale = true;
  } catch {
    /* offline: try later */
  }
}

/** Call on a route change: reloads if a newer version is live. */
export function reloadIfStale() {
  if (stale) location.reload();
}

try {
  void check();
  window.setInterval(() => void check(), 5 * 60_000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      if (stale) location.reload();
      else void check();
    }
  });
} catch {
  /* never breaks the app */
}
