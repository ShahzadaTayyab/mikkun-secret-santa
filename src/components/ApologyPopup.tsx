import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { useSession } from "../app/sessionContext";
import { isStaging } from "../lib/build";
import { logView } from "../lib/report";
import { Mikkun, type MikkunMood } from "./mikkun";

// Mikkun's apology (Dec 11): the app was down for an hour (a settings save wiped the invite
// code). Everyone sees this once, the next time they open the app while logged in.
// "Ukkari nechatta" = oops, I accidentally fell asleep. Yes: happy "Shanku~". No: more tears.
// No again: evil Mikkun accepts the grudge.

const KEY = (isStaging ? "mk-staging-" : "mk-") + "apology-dec11";

export function apologyPending(): boolean {
  try {
    return !localStorage.getItem(KEY);
  } catch {
    return false;
  }
}
function markSeen(answer: string) {
  try {
    localStorage.setItem(KEY, answer);
  } catch {
    /* storage blocked */
  }
}

type Step = "ask" | "yes" | "no" | "grudge";

const STEP: Record<Step, { mood: MikkunMood; title: string; sub: string }> = {
  ask: { mood: "sob", title: "Gomen ne~ ukkari nechatta… 💤🥺", sub: "(Oops, I accidentally fell asleep… and took the app with me!) Do you forgive me?" },
  yes: { mood: "cute", title: "Shanku~! ♡", sub: "You're the best. Mikkun is wide awake now, promise!" },
  no: { mood: "sob", title: "Pien… gomen gomen gomen!", sub: "It was only one hour… I'll never nap again. Onegai? 🥺" },
  grudge: { mood: "evil", title: "Fine. Hold your grudge…", sub: "I'll try my chances. Muahahaha 😈" },
};

export function ApologyPopup() {
  const { me } = useSession();
  const { pathname, search } = useLocation();
  // A link with ?apology=again shows it again on this phone (for the organizer to watch it).
  const again = new URLSearchParams(search).get("apology") === "again";
  const [step, setStep] = useState<Step | null>(null);
  const quiet = pathname.startsWith("/admin") || pathname.startsWith("/dev") || pathname === "/join";

  useEffect(() => {
    if (again) {
      try {
        localStorage.removeItem(KEY);
      } catch {
        /* storage blocked */
      }
    }
    if (!me || quiet || step || !apologyPending()) return;
    const t = window.setTimeout(() => {
      setStep("ask");
      logView("apology:shown");
    }, 900);
    return () => window.clearTimeout(t);
  }, [me, quiet, step, again]);

  if (!step) return null;
  const s = STEP[step];
  const evil = step === "grudge";
  const answer = (next: Step, done?: string) => {
    logView("apology:" + next);
    setStep(next);
    if (done) markSeen(done);
  };
  const close = () => {
    markSeen(step);
    setStep(null);
  };

  return (
    <div className="fixed inset-0 z-[970] flex items-center justify-center bg-[#3A2117]/45 px-4" role="dialog" aria-label="Mikkun says sorry">
      <div
        key={step}
        className={`mk-rise flex w-full max-w-[380px] flex-col items-center gap-3 rounded-[28px] border-2 px-5 pb-5 pt-4 text-center ${evil || step === "no" ? "mk-tremble" : ""}`}
        style={{
          background: evil ? "radial-gradient(circle at 50% 30%, #5A0A16 0%, #12060A 75%)" : "#FFFFFF",
          borderColor: evil ? "#FF2D55" : "#FF8A1F",
          boxShadow: evil ? "0 8px 0 #3A0610" : "0 8px 0 #FFC79A",
        }}
      >
        <Mikkun mood={s.mood} size={140} hat={evil ? "off" : "on"} hair={evil ? "spiky" : "none"} />
        <div className="flex flex-col gap-1">
          <span className={`font-heading text-[22px] font-bold leading-tight ${evil ? "text-[#FF2D55]" : "text-ink"}`}>{s.title}</span>
          <span className={`text-[14px] ${evil ? "text-[#FFD7DE]" : "text-muted"}`}>{s.sub}</span>
        </div>

        {step === "ask" && (
          <div className="flex w-full gap-2">
            <button onClick={() => answer("yes", "yes")} className="min-h-[52px] flex-1 rounded-full border-0 bg-mikan font-heading text-[18px] font-bold text-ink shadow-[0_5px_0_#E8590C]">
              Yes~ ♡
            </button>
            <button onClick={() => answer("no")} className="min-h-[52px] flex-1 rounded-full border-2 border-line bg-white font-heading text-[18px] font-bold text-ink">
              No!
            </button>
          </div>
        )}
        {step === "no" && (
          <div className="flex w-full gap-2">
            <button onClick={() => answer("yes", "yes-after-no")} className="min-h-[52px] flex-1 rounded-full border-0 bg-mikan font-heading text-[18px] font-bold text-ink shadow-[0_5px_0_#E8590C]">
              Okay, okay~
            </button>
            <button onClick={() => answer("grudge", "grudge")} className="min-h-[52px] flex-1 rounded-full border-2 border-line bg-white font-heading text-[16px] font-bold text-ink">
              No, I don&rsquo;t
            </button>
          </div>
        )}
        {(step === "yes" || step === "grudge") && (
          <button
            onClick={close}
            className={`min-h-[52px] w-full rounded-full border-0 font-heading text-[18px] font-bold ${evil ? "bg-[#FF2D55] text-white shadow-[0_5px_0_#7A0A1E]" : "bg-mikan text-ink shadow-[0_5px_0_#E8590C]"}`}
          >
            {evil ? "…okay bye 😈" : "Yay~ let's go"}
          </button>
        )}
      </div>
    </div>
  );
}
