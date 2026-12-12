import { useCallback, useEffect, useState } from "react";
import { api, type PokeState } from "../lib/api";
import { PunishCard } from "./PunishCard";
import { countdown, shortDateTime } from "../lib/time";

// Mikkun's trial (Dec 11): Forgive vs Punish, totals only, never names. Verdict at the time
// in app_private.settings ('apology_verdict_at'): more than 3 punish = guilty.

type Meter = { forgave: number; punish: number; deciding: number; verdict_at: string | null; server_now: string; verdict: "guilty" | "forgiven" | null };

/** The trial card. Once the organizer's appeal sentence is on (Dec 12), the punishment card instead. */
export function ApologyMeter({ compact = false }: { compact?: boolean }) {
  const [p, setP] = useState<PokeState | null>(null);
  const [pOffset, setPOffset] = useState(0);
  const onState = useCallback((s: PokeState) => setP(s), []);
  useEffect(() => {
    if (compact) return;
    let alive = true;
    const load = () =>
      api.mikkunPokes().then((s) => {
        if (!alive) return;
        setP(s);
        setPOffset(new Date(s.server_now).getTime() - Date.now());
      }).catch(() => {});
    void load();
    const t = window.setInterval(load, 20_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [compact]);
  if (!compact && p?.sentence) return <PunishCard state={p} offset={pOffset} onState={onState} />;
  return <TrialMeter compact={compact} />;
}

function TrialMeter({ compact }: { compact: boolean }) {
  const [m, setM] = useState<Meter | null>(null);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    const load = () =>
      api.apologyMeter().then((x) => {
        if (!alive) return;
        setM(x);
        setOffset(new Date(x.server_now).getTime() - Date.now());
      }).catch(() => {});
    void load();
    const t = window.setInterval(load, 30_000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      alive = false;
      window.clearInterval(t);
      window.clearInterval(tick);
    };
  }, []);

  if (!m) return null;
  const total = m.forgave + m.punish || 1;
  const left = m.verdict_at ? new Date(m.verdict_at).getTime() - (now + offset) : null;
  const guilty = m.verdict === "guilty";

  return (
    <div className={`flex flex-col gap-1.5 rounded-[20px] border-2 bg-white px-3.5 py-3 text-left ${compact ? "w-full" : ""}`} style={{ borderColor: guilty ? "#FF2D55" : "#FFC0D3" }}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-heading text-[17px] font-bold">Mikkun&rsquo;s trial ⚖️</span>
        <span className="text-[11px] font-extrabold text-muted">
          {m.verdict ? "Verdict is in" : left !== null && left > 0 ? `Verdict in ${countdown(left)}` : "Verdict any second~"}
        </span>
      </div>
      {m.verdict ? (
        <span className="font-heading text-[22px] font-bold" style={{ color: guilty ? "#E0102F" : "#1E7A4C" }}>
          {guilty ? "GUILTY 😈 Mikkun will be punished!" : "FORGIVEN ✨ Mikkun is safe… for now"}
        </span>
      ) : null}
      <div className="flex h-3.5 overflow-hidden rounded-full bg-[#F4EEF0]" role="img" aria-label={`${m.forgave} forgave, ${m.punish} want punishment`}>
        <div style={{ width: (m.forgave / total) * 100 + "%", background: "#7BC79A" }} />
        <div style={{ width: (m.punish / total) * 100 + "%", background: "#FF4F7B" }} />
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] font-extrabold">
        <span style={{ color: "#1E7A4C" }}>♡ {m.forgave} forgave</span>
        <span style={{ color: "#C40F2B" }}>😈 {m.punish} want punishment</span>
        {m.deciding > 0 && <span className="text-muted">🤔 {m.deciding} deciding</span>}
      </div>
      {!compact && (
        <span className="text-[11px] text-muted">
          More than 3 😈 = punishment. {m.verdict_at && !m.verdict ? `Verdict ${shortDateTime(m.verdict_at)}.` : ""}
        </span>
      )}
    </div>
  );
}
