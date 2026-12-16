import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useSession } from "../app/sessionContext";
import { api } from "../lib/api";
import { isStaging } from "../lib/build";
import { logView } from "../lib/report";
import { mikkunBack } from "../lib/yuzuMode";
import { Mikkun } from "./mikkun";

// Dec 16 (Tayyab): Mikkun's comeback. Once per phone after the petition brought him back:
// thank you; Yuzu-kun turned the wishlists into hints, difficult right?; so ask your person
// secret questions. Test link: ?comeback=again.

const KEY = (isStaging ? "mk-staging-" : "mk-") + "comeback";
let pending = false;
/** The comeback is about to show or is open (the question popup waits for it). */
export function comebackPending(): boolean {
  return pending;
}
let linkResetDone = false;

const STEPS = ["thanks", "hints", "ask"] as const;
type Step = (typeof STEPS)[number];

export function ComebackPopup() {
  const { me } = useSession();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step | null>(null);
  const quiet = pathname.startsWith("/admin") || pathname.startsWith("/dev") || pathname === "/join";
  const again = new URLSearchParams(search).get("comeback") === "again";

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
    if (!me || !me.drawn || quiet || step || seen) return;
    let alive = true;
    pending = true;
    api.mikkunPokes().then((s) => {
      if (!alive) return;
      if (!mikkunBack(s)) {
        pending = false;
        return;
      }
      window.setTimeout(() => {
        if (!alive) return;
        try {
          localStorage.setItem(KEY, "seen");
        } catch {
          /* storage blocked */
        }
        setStep("thanks");
        logView("comeback:shown");
      }, 900);
    }, () => {
      pending = false;
    });
    return () => {
      alive = false;
    };
  }, [me, quiet, step, again]);

  if (!step) return null;
  const n = STEPS.indexOf(step);
  const next = () => {
    const to = STEPS[n + 1];
    logView("comeback:" + (to ?? "closed"));
    setStep(to ?? null);
    if (!to) pending = false;
  };
  const btn = (label: string, onClick: () => void) => (
    <button onClick={onClick} className="mt-1 min-h-12 w-full rounded-full border-0 bg-mikan font-heading text-[19px] font-bold text-ink shadow-[0_4px_0_#E8590C]">
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[970] flex items-end justify-center bg-[#3A2117]/40 px-4 pb-[max(20px,env(safe-area-inset-bottom))] sm:items-center">
      <div role="dialog" aria-label="Mikkun is back" className="mk-rise flex w-full max-w-[400px] flex-col items-center gap-2.5 rounded-[28px] border-2 border-mikan bg-white px-5 pb-5 pt-4 text-center shadow-[0_8px_0_#FFC79A]">
        <span className="text-[12px] font-extrabold uppercase tracking-wide text-muted">Mikkun is back · {n + 1}/3</span>
        {step === "thanks" && (
          <>
            <Mikkun real mood="sorry" size={140} animated={false} />
            <span className="font-heading text-[24px] font-bold leading-tight">I&rsquo;m back! Arigatou~ 🎉</span>
            <p className="m-0 text-[15px] leading-snug">Thank you everyone for signing my petition! The Big Boss ended my probation. I won&rsquo;t doze off again. Probably.</p>
            {btn("Okaeri, Mikkun 🍊", next)}
          </>
        )}
        {step === "hints" && (
          <>
            <Mikkun real mood="why" size={140} animated={false} />
            <span className="font-heading text-[24px] font-bold leading-tight">But while I was gone…</span>
            <p className="m-0 text-[15px] leading-snug">Yuzu-kun turned all your wishlists into hints. Difficult, right? 😅 &ldquo;Something round that makes people happy&rdquo;?! Ehh? What does that even mean?</p>
            {btn("So difficult 😩", next)}
          </>
        )}
        {step === "ask" && (
          <>
            <Mikkun real mood="naughty" size={140} animated={false} />
            <span className="font-heading text-[24px] font-bold leading-tight">My comeback gift for you</span>
            <p className="m-0 text-[15px] leading-snug">
              Ask your person up to <b>3 secret questions</b>, like &ldquo;Cozy or cute?&rdquo; I&rsquo;ll ask in my own words, so they never know it&rsquo;s you. Their answer comes back to you.
            </p>
            {btn("Ask my person 🕵️", () => {
              next();
              navigate("/person");
            })}
            <button onClick={next} className="min-h-10 border-0 bg-transparent text-[13px] font-extrabold text-muted">
              Later
            </button>
          </>
        )}
      </div>
    </div>
  );
}
