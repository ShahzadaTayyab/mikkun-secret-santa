import type { ReactNode } from "react";

// Shared building blocks for Santa HQ (Admin.tsx and AdminDashboard.tsx).

export type RunFn = (fn: () => Promise<unknown>, ok?: string) => Promise<boolean>;

export function Tile({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "good" | "warn" | "bad" }) {
  const border = tone === "bad" ? "#E0102F" : tone === "warn" ? "#F2B33D" : tone === "good" ? "#7BC79A" : "#FFD3E0";
  return (
    <div className="flex flex-col gap-0.5 rounded-[18px] border-2 bg-white px-4 py-3.5" style={{ borderColor: border }}>
      <span className="text-[13px] font-extrabold text-muted">{label}</span>
      <span className="font-heading text-[30px] font-bold leading-[1.1] sm:text-[34px]">{value}</span>
      <span className="text-[12px] text-muted">{note}</span>
    </div>
  );
}

export function Section({ title, children, className = "", right }: { title: string; children: ReactNode; className?: string; right?: ReactNode }) {
  return (
    <section className={`flex min-w-0 flex-col gap-2 rounded-[18px] border-2 border-[#FFD3E0] bg-white px-4 py-3.5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 font-heading text-[20px] font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

/** Green / red / grey pill for a pass-fail line. */
export function Status({ ok, children }: { ok: boolean | null; children: ReactNode }) {
  const c = ok === null ? ["#F4EEF0", "#8A4B35"] : ok ? ["#EFFAF3", "#1E7A4C"] : ["#FFF0F2", "#C40F2B"];
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-extrabold" style={{ background: c[0], color: c[1] }}>
      {ok === null ? "•" : ok ? "✓" : "✕"} {children}
    </span>
  );
}

export const smallBtn = "min-h-10 rounded-full border-2 border-line bg-white px-3.5 text-[13px] font-extrabold text-ink disabled:opacity-50";
export const field = "min-h-11 rounded-xl border-2 border-[#FFD3E0] bg-[#FFF7FA] px-3 text-[16px] text-ink outline-none focus:border-mikan";

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const m = Math.round((now - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function hoursSince(iso: string | null | undefined, now = Date.now()): number | null {
  return iso ? (now - new Date(iso).getTime()) / 3600000 : null;
}
