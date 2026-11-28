// Every date is shown in Japan time, whatever the phone's own time zone.
export const TZ = "Asia/Tokyo";

/** "Thursday, December 3" */
export function longDay(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
}

/** "Thursday" */
export function weekday(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, weekday: "long" });
}

/** "Wed, Dec 9, 9:00 pm" */
export function shortDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso)
    .toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    .replace(" AM", " am")
    .replace(" PM", " pm");
}

/** "Wed, Dec 23" */
export function shortDay(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
}

/** "2d 14:22:09" (or "14:22:09" on the last day). */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const hh = String(Math.floor((s % 86400) / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return d > 0 ? `${d}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

/** ISO -> value for <input type="datetime-local">, in Japan time. */
export function toJstInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${p("year")}-${p("month")}-${p("day")}T${p("hour")}:${p("minute")}`;
}

/** <input type="datetime-local"> value, read as Japan time -> ISO. */
export function fromJstInput(v: string): string | undefined {
  return v ? new Date(`${v}:00+09:00`).toISOString() : undefined;
}

export const yen = (n: number) => "¥" + Number(n).toLocaleString("en-US");
