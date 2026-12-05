// Fire-and-forget error reports and screen views. Nothing here is ever awaited by a
// user action, and nothing here can throw. Reports that can't be sent (offline) wait
// in a small queue on the phone and go out with the next one, or when back online.
import { buildSha } from "./build";
import { storage } from "./storage";
import { supabase } from "./supabase";

type Report = { screen: string; code: string; message: string; extra: Record<string, unknown> };

const QUEUE = "error-queue";
const MAX_QUEUE = 20;
const MAX_PER_PAGE = 50;
let sentThisPage = 0;
const recent = new Map<string, number>();

export function currentScreen(): string {
  try {
    return location.hash.replace(/^#/, "").split("?")[0] || "/";
  } catch {
    return "?";
  }
}

function loadQueue(): Report[] {
  try {
    const v: unknown = JSON.parse(storage.get(QUEUE) ?? "[]");
    return Array.isArray(v) ? (v as Report[]) : [];
  } catch {
    return [];
  }
}
let queued = loadQueue().length > 0;
function saveQueue(q: Report[]) {
  queued = q.length > 0;
  storage.set(QUEUE, q.length ? JSON.stringify(q.slice(-MAX_QUEUE)) : null);
}

/** Called after any successful request: the connection is back, so send what waited. */
export function connectionWorks(): void {
  if (queued) void flushReports();
}

function timeout<T>(p: PromiseLike<T>, ms: number): Promise<T> {
  return Promise.race([Promise.resolve(p), new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
}

/** true = delivered (or nowhere to deliver), false = try again later. */
async function send(r: Report): Promise<boolean> {
  if (!supabase) return true;
  try {
    const { error } = await timeout(
      supabase.rpc("report_error", { p_token: storage.token(), p_screen: r.screen, p_code: r.code, p_message: r.message, p_extra: r.extra }),
      8000,
    );
    return !error;
  } catch {
    return false;
  }
}

let flushing = false;
export async function flushReports(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    let q = loadQueue();
    while (q.length) {
      if (!(await send(q[0]))) break;
      q = q.slice(1);
      saveQueue(q);
    }
  } catch {
    /* never throws */
  } finally {
    flushing = false;
  }
}

/** Sends an error report in the background. Same message more than once in 30 s is dropped. */
export function reportError(code: string, message: string, extra: Record<string, unknown> = {}): void {
  try {
    const key = code + "|" + message;
    const now = Date.now();
    if ((recent.get(key) ?? 0) > now - 30_000 || sentThisPage >= MAX_PER_PAGE) return;
    recent.set(key, now);
    sentThisPage++;
    const r: Report = {
      screen: currentScreen(),
      code: String(code).slice(0, 80),
      message: String(message).slice(0, 500),
      extra: { ...extra, at: new Date(now).toISOString(), build: buildSha.slice(0, 12), online: navigator.onLine },
    };
    void send(r).then((ok) => {
      if (ok) void flushReports();
      else saveQueue([...loadQueue(), r]);
    });
  } catch {
    /* never throws */
  }
}

export function errorText(e: unknown): { code: string; message: string; stack?: string } {
  if (e instanceof Error) return { code: e.name || "Error", message: e.message || String(e), stack: e.stack?.slice(0, 1500) };
  return { code: "Error", message: typeof e === "string" ? e : JSON.stringify(e)?.slice(0, 500) ?? String(e) };
}

/** window.onerror and unhandled promise rejections. Call once at startup. */
export function installGlobalErrorReporting(): void {
  try {
    window.addEventListener("error", (ev) => {
      const t = errorText(ev.error ?? ev.message);
      reportError(t.code, t.message, { kind: "onerror", stack: t.stack, source: ev.filename, line: ev.lineno, col: ev.colno });
    });
    window.addEventListener("unhandledrejection", (ev) => {
      const t = errorText(ev.reason);
      reportError(t.code, t.message, { kind: "unhandledrejection", stack: t.stack });
    });
    window.addEventListener("online", () => void flushReports());
    void flushReports();
  } catch {
    /* never throws */
  }
}

const lastView = new Map<string, number>();
/** Screen view for "last seen". Once per screen per 10 minutes per page load (the server throttles too). */
export function logView(screen: string): void {
  try {
    const token = storage.token();
    if (!supabase || !token) return;
    const now = Date.now();
    if ((lastView.get(screen) ?? 0) > now - 10 * 60_000) return;
    lastView.set(screen, now);
    void timeout(supabase.rpc("log_view", { p_token: token, p_screen: screen }), 8000).catch(() => {});
  } catch {
    /* never throws */
  }
}
