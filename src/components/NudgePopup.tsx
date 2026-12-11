import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useSession } from "../app/sessionContext";
import { logView } from "../lib/report";
import { apologyPending } from "./ApologyPopup";
import { Mikkun, type MikkunMood } from "./mikkun";

// Mikkun's nudge (Dec 6). The team can't be reminded in LINE, so when someone opens the
// app and still has something to do, Mikkun pops up with their next step and one button
// that takes them there. Once per app open, never on Santa HQ, never once they're done.

type Nudge = { key: string; mood: MikkunMood; title: string; sub: string; cta: string; to: string };

function nudgeFor(step: string, wishes: number, name: string, path: string): Nudge | null {
  if (step === "invited" || step === "joined") {
    if (wishes < 3) {
      const left = 3 - wishes;
      return {
        key: "wishlist", mood: "teary", title: `Okaeri, ${name}!`,
        sub: `Your wishlist needs ${left} more wish${left === 1 ? "" : "es"}~ Onegai, Mikkun is waiting.`,
        cta: path === "/wishlist" ? "Okay, adding now~" : "Add wishes", to: "/wishlist",
      };
    }
    // 3+ wishes but never tapped I'm done: straight to the deal (it only needs 3 wishes).
    return {
      key: "done", mood: "naughty", title: `You're ready, ${name}!`,
      sub: "3 wishes, sugoi! Now Mikkun has a secret deal for you. Just between us~",
      cta: "Let's go", to: "/deal",
    };
  }
  if (step === "wishlist") {
    if (path === "/deal") return null;
    return {
      key: "deal", mood: "naughty", title: `Psst… ${name}~`,
      sub: "I have a secret deal for you. Just between us. 2 quick rounds, ehehe.",
      cta: "Let's go", to: "/deal",
    };
  }
  return null;
}

let shownThisOpen = false;   // module level: once per app open (a reload counts as a new open)

export function NudgePopup() {
  const { me, pub } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [nudge, setNudge] = useState<Nudge | null>(null);

  const quiet = pathname.startsWith("/admin") || pathname.startsWith("/dev") || pathname === "/join" || pathname === "/teaser";
  const registrationOpen = pub?.stage === "registration" || pub?.stage === "waiting";

  useEffect(() => {
    if (shownThisOpen || !me || me.drawn || quiet || !registrationOpen || apologyPending()) return;   // the apology goes first
    const n = nudgeFor(me.step, me.wishlist_count, me.first_name, pathname);
    if (!n) return;
    const t = window.setTimeout(() => {
      if (apologyPending()) return;   // checked again: the apology may have just been reset to show
      shownThisOpen = true;
      setNudge(n);
      logView("nudge:" + n.key);
    }, 1200);
    return () => window.clearTimeout(t);
  }, [me, pathname, quiet, registrationOpen]);

  if (!nudge) return null;
  const close = () => setNudge(null);

  return (
    <div className="fixed inset-0 z-[960] flex items-end justify-center bg-[#3A2117]/35 px-4 pb-[max(20px,env(safe-area-inset-bottom))] sm:items-center" onClick={close}>
      <div
        role="dialog"
        aria-label={nudge.title}
        onClick={(e) => e.stopPropagation()}
        className="mk-rise flex w-full max-w-[400px] flex-col items-center gap-3 rounded-[28px] border-2 border-mikan bg-white px-5 pb-5 pt-4 text-center shadow-[0_8px_0_#FFC79A]"
      >
        <Mikkun mood={nudge.mood} size={130} />
        <div className="flex flex-col gap-1">
          <span className="font-heading text-[24px] font-bold leading-tight text-ink">{nudge.title}</span>
          <span className="text-[14px] text-muted">{nudge.sub}</span>
        </div>
        <button
          onClick={() => {
            logView("nudge-go:" + nudge.key);
            close();
            if (pathname !== nudge.to) navigate(nudge.to);
          }}
          className="min-h-[54px] w-full rounded-full border-0 bg-mikan font-heading text-[19px] font-bold text-ink shadow-[0_5px_0_#E8590C]"
        >
          {nudge.cta}
        </button>
        <button onClick={close} className="min-h-10 border-0 bg-transparent px-4 text-[14px] font-extrabold text-muted">
          Later
        </button>
      </div>
    </div>
  );
}
