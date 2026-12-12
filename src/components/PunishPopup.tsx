import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useSession } from "../app/sessionContext";
import { api } from "../lib/api";
import { isStaging } from "../lib/build";
import { logView } from "../lib/report";
import { YUZU_IMG, mikkunBack, setYuzuMode } from "../lib/yuzuMode";
import { Mikkun } from "./mikkun";
import { PUNISH_IMG } from "./PunishCard";
import { ProtestMikkun } from "./ProtestMikkun";

// Dec 12 (Tayyab): the suspension story, once per phone while the switch is on. Five screens:
// last night he was forgiven and fell asleep again; a late vote at 2:45 AM and the Big Boss
// counted it; Yuzu-kun arrives with a letter; SUSPENDED, Mikkun cries and begs; Yuzu-kun takes
// over until everyone forgives Mikkun. The late voter is never named.
// Test link: ?punish=again shows it again on this phone.

const KEY = (isStaging ? "mk-staging-" : "mk-") + "punish-suspended";
// Dec 13: the overnight news (Yuzu-kun's all-nighter, the draw moved). Phones that already saw
// the story get only this screen.
const NEWS = (isStaging ? "mk-staging-" : "mk-") + "punish-allnighter";
// Dec 13: Mikkun's petition. Phones that saw everything else get only this screen.
const PETITION = (isStaging ? "mk-staging-" : "mk-") + "punish-petition";
let open = false;
let due = false;
let linkResetDone = false;   // module level: the test link resets once per page load, even across remounts
/** The appeal is open or about to open (the nudge waits for it). */
export function punishPending(): boolean {
  return open || due;
}

const STEPS = ["night", "late", "car", "suspended", "boss", "allnighter", "petition"] as const;
type Step = (typeof STEPS)[number];

export function PunishPopup() {
  const { me } = useSession();
  const { pathname, search } = useLocation();
  const [step, setStep] = useState<Step | null>(null);
  const [petition, setPetition] = useState({ n: 0, goal: 6, signed: false, passed: false });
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
        localStorage.removeItem(NEWS);
        localStorage.removeItem(PETITION);
      } catch {
        /* storage blocked */
      }
    }
    let seen = true;
    let newsSeen = true;
    let petitionSeen = true;
    try {
      seen = Boolean(localStorage.getItem(KEY));
      newsSeen = Boolean(localStorage.getItem(NEWS));
      petitionSeen = Boolean(localStorage.getItem(PETITION));
    } catch {
      /* storage blocked: never show */
    }
    if (!me || me.drawn || quiet || step || (seen && newsSeen && petitionSeen)) return;
    let alive = true;
    due = true;
    api.mikkunPokes().then((s) => {
      if (!alive) return;
      setPetition({ n: s.signatures ?? 0, goal: s.goal ?? 6, signed: Boolean(s.signed), passed: Boolean(s.passed) });
      if (s.sentence !== "appeal" || s.drawn) {
        due = false;
        return;
      }
      window.setTimeout(() => {
        if (!alive) return;
        try {
          localStorage.setItem(KEY, "seen");   // once, even if they close the app halfway
          localStorage.setItem(NEWS, "seen");
          localStorage.setItem(PETITION, "seen");
        } catch {
          /* storage blocked */
        }
        const first: Step = !seen ? "night" : !newsSeen ? "allnighter" : "petition";
        setStep(first);
        log(first === "night" ? "shown" : first);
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

  const n = STEPS.indexOf(step);
  const next = () => go(STEPS[n + 1] ?? null, STEPS[n + 1] ?? "closed");
  // Plain functions, not components: a component defined here would remount on every render.
  const nextBtn = (label = "Next ›") => (
    <button onClick={next} className="mt-1 min-h-12 w-full rounded-full border-0 bg-mikan font-heading text-[19px] font-bold text-ink shadow-[0_4px_0_#E8590C]">
      {label}
    </button>
  );
  const title = (kicker: string, text: string) => (
    <>
      <span className="text-[12px] font-extrabold uppercase tracking-wide text-muted">{kicker} · {n + 1}/{STEPS.length}</span>
      <span className="font-heading text-[24px] font-bold leading-tight">{text}</span>
    </>
  );

  return (
    <div className="fixed inset-0 z-[970] flex items-end justify-center bg-[#2A0A12]/55 px-4 pb-[max(20px,env(safe-area-inset-bottom))] sm:items-center">
      <div
        role="dialog"
        aria-label="What happened to Mikkun"
        className="mk-rise flex max-h-[92dvh] w-full max-w-[400px] flex-col items-center gap-2.5 overflow-y-auto rounded-[28px] border-2 border-line bg-white px-5 pb-5 pt-4 text-center shadow-[0_8px_0_#FFC0D3]"
      >
        {step === "night" && (
          <>
            {title("Last night", "FORGIVEN ✨")}
            <div className="flex items-end justify-center">
              <Mikkun real mood="naughty" size={150} animated={false} />
              <Mikkun real mood="sleep" size={130} animated={false} />
            </div>
            <p className="m-0 text-[15px] leading-snug">The verdict came in. Mikkun was so proud of himself… and fell right back asleep.</p>
            {nextBtn()}
          </>
        )}
        {step === "late" && (
          <>
            {title("2:45 AM", "One more vote")}
            <img src={PUNISH_IMG("chair")} alt="The Big Boss's chair in a dark office" className="w-[200px]" />
            <p className="m-0 text-[15px] leading-snug">
              A late vote came in. Too late… but after Mikkun&rsquo;s behavior, the Big Boss stepped in: <b>&ldquo;We count it.&rdquo;</b> Nobody knows whose side he&rsquo;s on.
            </p>
            {nextBtn()}
          </>
        )}
        {step === "car" && (
          <>
            {title("This morning", "A black car pulled up")}
            <img src={YUZU_IMG("yuzu-glasses")} alt="Yuzu-kun pushing up his glasses" className="w-[170px]" />
            <p className="m-0 text-[15px] leading-snug">
              Out stepped <b>Yuzu-kun</b>: Mikkun&rsquo;s little brother, and CEO. He was holding a letter.
            </p>
            {nextBtn()}
          </>
        )}
        {step === "suspended" && (
          <>
            {title("The letter", "SUSPENDED")}
            <div className="flex items-end justify-center gap-1">
              <img src={YUZU_IMG("mikkun-cry")} alt="Mikkun crying in a suit" className="w-[140px]" />
              <img src={YUZU_IMG("mikkun-beg")} alt="Mikkun begging in a suit" className="w-[130px]" />
            </div>
            <p className="m-0 text-[15px] leading-snug">
              Mikkun cried. He put on a proper suit. He begged. But Yuzu-kun is his polar opposite.
            </p>
            {nextBtn()}
          </>
        )}
        {step === "boss" && (
          <>
            {title("New management", "Yuzu-kun is in charge")}
            <img src={YUZU_IMG("mikkun-leggrab")} alt="Mikkun hugging Yuzu-kun's leg, Yuzu-kun unimpressed" className="w-[250px]" />
            <p className="m-0 text-[15px] leading-snug">
              Until everyone forgives Mikkun, Yuzu-kun runs the app. Serious. Strict. …Still kind of cute.
            </p>
            {nextBtn("Yoroshiku, Yuzu-kun 👓")}
          </>
        )}
        {step === "allnighter" && (
          <>
            {title("Overnight", "Yuzu-kun pulled an all-nighter")}
            <img src={YUZU_IMG("yuzu-sideeye")} alt="Yuzu-kun, tired but serious" className="w-[150px]" />
            <p className="m-0 text-[15px] leading-snug">
              Mikkun had accepted anything as a wish, even exact product links. Yuzu-kun worked all night turning every wish into a
              proper <b>hint</b>, so your gift stays a surprise. That&rsquo;s why the draw moved to <b>today 12:00</b>.
            </p>
            <div className="flex w-full items-center gap-2 rounded-[16px] bg-[#FFF3F6] px-2 py-1.5 text-left">
              <img src={YUZU_IMG("mikkun-beg")} alt="Mikkun" className="w-[54px] flex-none" />
              <span className="text-[14px] font-extrabold">&ldquo;Wait… the Big Boss fell asleep too?! Then I want a retrial!&rdquo;</span>
            </div>
            {nextBtn()}
          </>
        )}
        {step === "petition" && (
          <>
            {title("Right now", "Mikkun's petition")}
            <ProtestMikkun width={130} />
            <p className="m-0 text-[15px] leading-snug">
              &ldquo;The Big Boss dozed off too! Everyone makes mistakes. I want a second chance!&rdquo; Mikkun is collecting
              signatures. At <b>{petition.goal}</b> he gets his job back right after the draw, on probation. Yuzu-kun runs the draw either way.
            </p>
            <span className="text-[13px] font-extrabold">
              {petition.passed ? "✍️ The petition already passed!" : `✍️ ${Math.min(petition.n, petition.goal)} of ${petition.goal} signed`}
            </span>
            {petition.signed ? (
              nextBtn("You signed ✓ Close")
            ) : (
              <div className="mt-1 flex w-full gap-2">
                <button
                  onClick={() => {
                    log("signed");
                    api.signPetition().then((s) => mikkunBack(s) && setYuzuMode(false), () => {});
                    setStep(null);
                  }}
                  className="min-h-12 flex-[1.4] rounded-full border-0 bg-mikan font-heading text-[16px] font-bold text-ink shadow-[0_4px_0_#E8590C]"
                >
                  Sign it ✍️
                </button>
                <button onClick={() => go(null, "notYet")} className="min-h-12 flex-1 rounded-full border-2 border-line bg-white font-heading text-[16px] font-bold text-ink">
                  Not yet 😑
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
