import { YUZU_IMG } from "../lib/yuzuMode";

// Dec 13: Mini Mikkun protesting with a cardboard sign ("The boss dozed too!"). The sign is
// drawn here until a sticker with the sign arrives (public/yuzu/mikkun-protest.webp).
export function ProtestMikkun({ width = 76, className = "" }: { width?: number; className?: string }) {
  return (
    <div className={`relative flex flex-col items-center ${className}`} style={{ width }} role="img" aria-label="Mikkun holding a protest sign: The boss dozed too!">
      <div
        className="z-[1] -mb-2 rotate-[-6deg] rounded-[6px] border-2 border-[#8A5A2B] bg-[#D9A866] px-1 py-0.5 text-center font-heading font-bold leading-[1.05] text-[#3A2117] shadow-[0_2px_0_#8A5A2B]"
        style={{ fontSize: Math.max(9, width * 0.13), width: width * 1.05 }}
      >
        THE BOSS DOZED TOO!
      </div>
      <img src={YUZU_IMG("mikkun-beg")} alt="" style={{ width }} />
    </div>
  );
}
