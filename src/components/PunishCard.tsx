import { useEffect, useState } from "react";
import { api, type PokeState } from "../lib/api";
import { YUZU_IMG, mikkunBack, setYuzuMode } from "../lib/yuzuMode";
import { Mikkun } from "./mikkun";
import { ProtestMikkun } from "./ProtestMikkun";

// Dec 12-13 (Tayyab): Mikkun is suspended; Yuzu-kun runs the app. Mikkun protests (the Big Boss
// dozed too) and collects signatures; at the goal he is reinstated. Replaces the trial meter.

export const PUNISH_IMG = (name: string) => `${import.meta.env.BASE_URL}punish/${name}.webp`;
const YUZU_LINES = ["Rules are rules. 👓", "Wishlists are now hints. You're welcome.", "Draw night starts on time.", "Mikkun is… on leave.", "A petition? Hmph."];

export function PunishCard({ state, onState }: { state: PokeState; onState: (s: PokeState) => void }) {
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = window.setInterval(() => setTick((x) => x + 1), 6000);
    return () => window.clearInterval(t);
  }, []);
  const goal = state.goal ?? 6;
  const n = Math.min(state.signatures ?? 0, goal);

  if (mikkunBack(state)) {
    return (
      <div className="flex items-center gap-2.5 rounded-[20px] border-2 border-mikan bg-white px-3 py-2.5 text-left">
        <Mikkun real mood="cute" size={80} animated={false} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-heading text-[18px] font-bold leading-tight">Mikkun is back! 🎉</span>
          <span className="text-[13px] font-bold">Probation over. &ldquo;Arigatou, everyone~ Ask your person secret questions on their wishlist page!&rdquo;</span>
        </div>
      </div>
    );
  }

  const sign = async () => {
    setBusy(true);
    try {
      const s = await api.signPetition();
      onState(s);
      if (mikkunBack(s)) setYuzuMode(false);   // your signature brought him back
    } catch {
      /* the next poll shows the real state */
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-[20px] border-2 border-line bg-white px-3 py-2.5 text-left">
      <div className="flex items-center gap-2.5">
        <img src={YUZU_IMG(state.drawn ? "yuzu-ok" : "yuzu-glasses")} alt="Yuzu-kun" className="w-[70px] flex-none" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-heading text-[17px] font-bold leading-tight">Yuzu-kun is in charge</span>
          <span className="text-[12px] font-extrabold text-[#C40F2B]">Mikkun: suspended</span>
          <span className="text-[13px] font-bold">&ldquo;{state.drawn ? "The draw is done. Good work, everyone." : YUZU_LINES[tick % YUZU_LINES.length]}&rdquo;</span>
        </div>
        <ProtestMikkun width={62} className="flex-none self-end" />
      </div>
      <div className="flex flex-col gap-1 rounded-[14px] bg-[#FFF3E0] px-2.5 py-2">
        <span className="text-[13px] font-extrabold">
          {state.passed ? `✍️ Petition passed! Mikkun returns right after the draw, on probation.` : `✍️ Petition to bring Mikkun back: ${n} of ${goal}`}
        </span>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-[#F4E6D0]" role="img" aria-label={`${n} of ${goal} signatures`}>
          <div style={{ width: (n / goal) * 100 + "%", background: "#FF8A1F" }} />
        </div>
        {state.signed ? (
          <span className="text-[12px] font-bold text-muted">You signed ✓ Mikkun is grateful.</span>
        ) : state.passed ? (
          <button onClick={sign} disabled={busy} className="mt-0.5 min-h-10 rounded-full border-2 border-line bg-white font-heading text-[14px] font-bold text-ink disabled:opacity-60">
            Add your name too ✍️
          </button>
        ) : (
          <button
            onClick={sign}
            disabled={busy}
            className="mt-0.5 min-h-11 rounded-full border-0 bg-mikan font-heading text-[16px] font-bold text-ink shadow-[0_3px_0_#E8590C] disabled:opacity-60"
          >
            Sign it ✍️ Everyone makes mistakes
          </button>
        )}
      </div>
    </div>
  );
}
