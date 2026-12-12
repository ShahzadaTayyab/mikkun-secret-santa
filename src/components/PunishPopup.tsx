import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useSession } from "../app/sessionContext";
import { api } from "../lib/api";
import { isStaging } from "../lib/build";
import { logView } from "../lib/report";
import { PUNISH_IMG } from "./PunishCard";

// Dec 12 (Tayyab): the appeal. Once per phone, while the sentence is on and before the draw:
// 1 the trial said forgiven, but the boss overruled it: GUILTY. 2 Boss Shezy's sentence,
// Mikkun begs. 3 Yuzu-kun takes over; poke Mikkun to keep him awake.
// Test link: ?punish=again shows it again on this phone.

const KEY = (isStaging ? "mk-staging-" : "mk-") + "punish-appeal";
let open = false;
let due = false;
let linkResetDone = false;   // module level: the test link resets once per page load, even across remounts
/** The appeal is open or about to open (the nudge waits for it). */
export function punishPending(): boolean {
  return open || due;
}

type Step = "appeal" | "sentence" | "shift";

export function PunishPopup() {
  const { me } = useSession();
  const { pathname, search } = useLocation();
  const [step, setStep] = useState<Step | null>(null);
  const [run] = useState(() => Date.now().toString(36));
  const seq = useRef(0);
  const quiet = pathname.startsWith("/admin") || pathname.startsWith("/dev") || pathname === "/join";
  const again = new URLSearchParams(search).get("punish") === "again";
  const log = (name: string) => {
    logView(`punish:${run}:${seq.current}:${name}`);
    seq.current += 1;
  };

  useEffect(() => {
    if (again && !linkResetDone) {
      linkResetDone = true;
      try {
        localStorage.removeItem(KEY);
      } catch {
        /* storage blocked */
      }
    }
    let seen = true;
    try {
      seen = Boolean(localStorage.getItem(KEY));
    } catch {
      /* storage blocked: never show */
    }
    if (!me || me.drawn || quiet || step || seen) return;
    let alive = true;
    due = true;
    api.mikkunPokes().then((s) => {
      if (!alive) return;
      if (!s.sentence || s.drawn) {
        due = false;
        return;
      }
      window.setTimeout(() => {
        if (!alive) return;
        try {
          localStorage.setItem(KEY, "seen");   // once, even if they close the app halfway
        } catch {
          /* storage blocked */
        }
        setStep("appeal");
        log("shown");
      }, 900);
    }).catch(() => {
      due = false;
    });
    return () => {
      alive = false;
    };
  }, [me, quiet, step, again]);

  open = step !== null;
  if (step) due = false;
  if (!step) return null;
  const go = (next: Step | null, name: string) => {
    log(name);
    setStep(next);
  };

  return (
    <div className="fixed inset-0 z-[970] flex items-end justify-center bg-[#2A0A12]/55 px-4 pb-[max(20px,env(safe-area-inset-bottom))] sm:items-center">
      <div
        role="dialog"
        aria-label="Mikkun's appeal"
        className="mk-rise flex max-h-[92dvh] w-full max-w-[400px] flex-col items-center gap-2.5 overflow-y-auto rounded-[28px] border-2 border-[#FF2D55] bg-white px-5 pb-5 pt-4 text-center shadow-[0_8px_0_#FF9DB8]"
      >
        {step === "appeal" && (
          <>
            <span className="rounded-full bg-[#FFE3EA] px-3 py-1 text-[12px] font-extrabold text-[#C40F2B]">⚖️ APPEAL!</span>
            <img src={PUNISH_IMG("leggrab")} alt="Mikkun hugging Yuzu-kun's leg, crying" className="w-[240px]" />
            <div className="font-heading text-[30px] font-bold leading-none text-[#E0102F]">GUILTY 😈</div>
            <p className="m-0 text-[14px] leading-snug text-muted">
              The trial said forgiven… but a late 😈 vote came in, and Boss Mikkun bragged he can sleep whenever he wants.
              The boss has overruled it.
            </p>
            <button onClick={() => go("sentence", "sentence")} className="mt-1 min-h-12 w-full rounded-full border-0 bg-mikan font-heading text-[19px] font-bold text-ink shadow-[0_4px_0_#E8590C]">
              Uh oh… 😳
            </button>
          </>
        )}
        {step === "sentence" && (
          <>
            <span className="font-heading text-[22px] font-bold">Boss Shezy has spoken.</span>
            <div className="relative h-[190px] w-full">
              <img src={PUNISH_IMG("chair")} alt="The boss's chair, turned away" className="absolute right-0 top-0 w-[200px]" />
              <img src={PUNISH_IMG("dogeza")} alt="Mikkun bowing on the floor, crying" className="absolute bottom-0 left-0 w-[160px]" />
            </div>
            <div className="w-full rounded-[16px] bg-[#FFF3F6] px-3 py-2 text-[14px] font-extrabold">&ldquo;Boss, please forgive me! Please don&rsquo;t fire me 😭&rdquo;</div>
            <p className="m-0 text-[14px] leading-snug">
              <b>The sentence:</b> Mikkun is demoted to black-company worker. Overtime until the midnight draw. No sleeping. 💼
            </p>
            <div className="mt-1 flex w-full gap-2">
              <button onClick={() => go("shift", "servesRight")} className="min-h-12 flex-1 rounded-full border-0 bg-[#FF4F7B] font-heading text-[16px] font-bold text-white shadow-[0_4px_0_#C9284F]">
                Deserved it 😈
              </button>
              <button onClick={() => go("shift", "poorMikkun")} className="min-h-12 flex-1 rounded-full border-2 border-line bg-white font-heading text-[16px] font-bold text-ink">
                Poor Mikkun 🥺
              </button>
            </div>
          </>
        )}
        {step === "shift" && (
          <>
            <div className="flex items-end justify-center gap-1">
              <img src={PUNISH_IMG("shachiku")} alt="Mikkun, an exhausted office worker" className="w-[140px]" />
              <img src={PUNISH_IMG("yuzu")} alt="Yuzu-kun in his boss coat" className="w-[140px]" />
            </div>
            <span className="font-heading text-[22px] font-bold leading-tight">Yuzu-kun is in charge now 👓</span>
            <p className="m-0 text-[14px] leading-snug text-muted">
              Mikkun&rsquo;s strict little brother runs things until the draw. If Mikkun dozes off, poke him awake. Every poke counts~
            </p>
            <button onClick={() => go(null, "closed")} className="mt-1 min-h-12 w-full rounded-full border-0 bg-mikan font-heading text-[19px] font-bold text-ink shadow-[0_4px_0_#E8590C]">
              Got it, I&rsquo;ll poke him 👉
            </button>
          </>
        )}
      </div>
    </div>
  );
}
