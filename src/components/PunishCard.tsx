import { useEffect, useRef, useState } from "react";
import { api, type PokeState } from "../lib/api";
import { countdown } from "../lib/time";

// Dec 12 (Tayyab): Mikkun lost on appeal. Black-company overtime until the midnight draw.
// Everyone pokes him to keep him awake (team total, never names). Yuzu-kun, his strict
// brother, supervises. Two hours before the draw he begs to run it; after the draw he sleeps.

export const PUNISH_IMG = (name: string) => `${import.meta.env.BASE_URL}punish/${name}.webp`;
const AWAKE_SINCE = Date.parse("2026-12-12T02:00:00+09:00");   // the verdict
const YUZU_LINES = ["No naps. 👓", "Back to work, Mikkun.", "I'm watching you.", "Overtime builds character.", "Poke him if he blinks."];

function useNow(offset: number) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now() + offset), 1000);
    return () => window.clearInterval(t);
  }, [offset]);
  return now;
}

const hm = (ms: number) => `${Math.floor(ms / 3_600_000)}h ${String(Math.floor((ms % 3_600_000) / 60_000)).padStart(2, "0")}m`;

export function PunishCard({ state, offset, onState }: { state: PokeState; offset: number; onState: (s: PokeState) => void }) {
  const now = useNow(offset);
  const until = state.until ? Date.parse(state.until) : null;
  const left = until !== null ? until - now : null;
  const begging = left !== null && left > 0 && left < 2 * 3_600_000;
  const [extra, setExtra] = useState(0);   // taps not sent yet
  const [bump, setBump] = useState(0);
  const pending = useRef(0);
  const busy = useRef(false);
  const line = YUZU_LINES[Math.floor(now / 6000) % YUZU_LINES.length];

  // Send taps in batches, at most one call every 1.2 s.
  useEffect(() => {
    const t = window.setInterval(() => {
      if (busy.current || pending.current === 0) return;
      const n = Math.min(pending.current, 30);
      pending.current -= n;
      busy.current = true;
      api.pokeMikkun(n)
        .then((s) => {
          onState(s);
          setExtra(pending.current);
        })
        .catch(() => {
          pending.current += n;
        })
        .finally(() => {
          busy.current = false;
        });
    }, 1200);
    return () => window.clearInterval(t);
  }, [onState]);

  if (state.drawn) {
    return (
      <div className="flex items-center gap-3 rounded-[20px] border-2 border-[#C9B8F0] bg-white px-3 py-2.5 text-left">
        <img src={PUNISH_IMG("asleep")} alt="Mikkun asleep on his desk after his shift" className="w-[120px] flex-none" />
        <div className="flex flex-col">
          <span className="font-heading text-[18px] font-bold leading-tight">Shift over. Mikkun finally sleeps 💤</span>
          <span className="text-[12px] text-muted">Otsukaresama~ The team poked him {state.total} times.</span>
        </div>
      </div>
    );
  }

  const poke = () => {
    pending.current += 1;
    setExtra((x) => x + 1);
    setBump((b) => b + 1);
    navigator.vibrate?.(15);
  };

  return (
    <div className="flex flex-col gap-2 rounded-[20px] border-2 border-[#FF2D55] bg-white px-3.5 py-3 text-left">
      <div className="flex items-center justify-between gap-2">
        <span className="font-heading text-[17px] font-bold">Mikkun&rsquo;s sentence ⚖️</span>
        <span className="rounded-full bg-[#FFE3EA] px-2 py-0.5 text-[11px] font-extrabold text-[#C40F2B]">GUILTY on appeal</span>
      </div>
      <div className="flex items-center gap-2.5">
        <button
          onClick={poke}
          aria-label="Poke Mikkun awake"
          className="relative w-[112px] flex-none border-0 bg-transparent p-0"
        >
          <img
            key={bump}
            src={PUNISH_IMG(begging ? "leggrab" : "shachiku")}
            alt={begging ? "Mikkun hugging Yuzu-kun's leg, begging" : "Mikkun, an exhausted office worker with an energy drink"}
            className={bump ? "mk-shake-x w-full" : "w-full"}
          />
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-heading text-[16px] font-bold leading-tight">
            {begging ? "“Bossu~ please let me run the draw 😭”" : "Black-company overtime until the draw. No sleeping."}
          </span>
          <span className="text-[12px] font-extrabold text-[#C40F2B]">Awake for {hm(Math.max(0, now - AWAKE_SINCE))} 💀</span>
          {left !== null && left > 0 && <span className="text-[12px] text-muted">Shift ends in {countdown(left)}</span>}
        </div>
      </div>
      <button
        onClick={poke}
        className="min-h-12 rounded-full border-0 bg-mikan font-heading text-[19px] font-bold text-ink shadow-[0_4px_0_#E8590C] active:translate-y-[2px] active:shadow-[0_2px_0_#E8590C]"
      >
        👉 Poke him awake
      </button>
      <div className="flex items-center justify-between gap-2 text-[12px] font-extrabold">
        <span>🔥 {state.total + extra} pokes from the team</span>
        <span className="text-muted">You: {state.mine + extra}</span>
      </div>
      <div className="flex items-center gap-2 rounded-[14px] bg-[#FFF7DA] px-2 py-1.5">
        <img src={PUNISH_IMG("yuzu")} alt="Yuzu-kun, Mikkun's strict brother" className="w-[44px] flex-none" />
        <span className="text-[12px] font-extrabold">
          Yuzu-kun: <span className="font-bold">{line}</span>
        </span>
      </div>
    </div>
  );
}
