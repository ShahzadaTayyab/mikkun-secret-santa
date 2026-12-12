import { useEffect, useState } from "react";
import type { PokeState } from "../lib/api";
import { YUZU_IMG } from "../lib/yuzuMode";

// Dec 12 (Tayyab): Mikkun is suspended; his brother Yuzu-kun runs the app until everyone
// forgives him (the forgiveness part comes later). Replaces the trial meter while the switch is on.

export const PUNISH_IMG = (name: string) => `${import.meta.env.BASE_URL}punish/${name}.webp`;
const YUZU_LINES = ["Rules are rules. 👓", "Wishlists are closed. No exceptions.", "Draw night starts on time.", "Mikkun is… on leave.", "I'm watching. Politely."];

export function PunishCard({ state }: { state: PokeState }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setTick((x) => x + 1), 6000);
    return () => window.clearInterval(t);
  }, []);
  const line = state.drawn ? "The draw is done. Good work, everyone." : YUZU_LINES[tick % YUZU_LINES.length];

  return (
    <div className="flex items-center gap-2.5 rounded-[20px] border-2 border-line bg-white px-3 py-2.5 text-left">
      <img src={YUZU_IMG(state.drawn ? "yuzu-ok" : "yuzu-glasses")} alt="Yuzu-kun" className="w-[78px] flex-none" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-1.5">
          <span className="font-heading text-[17px] font-bold">Yuzu-kun is in charge</span>
        </span>
        <span className="text-[12px] font-extrabold text-[#C40F2B]">Mikkun: suspended until everyone forgives him</span>
        <span className="text-[13px] font-bold">&ldquo;{line}&rdquo;</span>
      </div>
      <img src={YUZU_IMG("mikkun-beg")} alt="Mikkun begging" className="w-[56px] flex-none self-end" />
    </div>
  );
}
