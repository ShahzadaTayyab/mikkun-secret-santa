import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useSession } from "../app/sessionContext";
import { isStaging } from "../lib/build";
import { logView } from "../lib/report";
import { ApologyMeter } from "./ApologyMeter";
import { punishPending } from "./PunishPopup";
import { Mikkun, type MikkunMood } from "./mikkun";

// Mikkun's apology (Dec 11): the app was down for an hour (a settings save wiped the invite
// code). Everyone sees this once, the next time they open the app while logged in.
// "Ukkari nechatta" = oops, I accidentally fell asleep. Yes: happy "Shanku~". No: more tears.
// No again: evil Mikkun accepts the grudge.

const KEY = (isStaging ? "mk-staging-" : "mk-") + "apology-dec11";
// Round 2 (Dec 11, Tayyab): only for people who forgave. Smug side-eye Mikkun brags about
// the creator's bet; "he's right, punish him" drops them back into the apology flow.
const KEY2 = (isStaging ? "mk-staging-" : "mk-") + "apology-round2";
// Round 3 (Dec 11): Boss Mikkun brags to people still on the forgave side; "you need
// punishment" makes him panic and drops them into the apology flow. Replaces round 2 for
// anyone who hasn't seen round 2 yet.
const KEY3 = (isStaging ? "mk-staging-" : "mk-") + "apology-round3";

function read(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function write(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* storage blocked */
  }
}

export function apologyPending(): boolean {
  try {
    return !localStorage.getItem(KEY);
  } catch {
    return false;
  }
}
const forgaveHere = () => (read(KEY) ?? "").startsWith("yes");
/** This phone forgave Mikkun and hasn't seen round 3 yet. */
function round3Pending(): boolean {
  return forgaveHere() && !read(KEY3);
}
/** Round 2, only if round 3 isn't due (round 3 supersedes it). */
function followupPending(): boolean {
  return forgaveHere() && !read(KEY2) && !round3Pending();
}
let openNow = false;
// Dec 12: the trial ended at 2 AM, so the apology rounds no longer open by themselves.
// The test links (?apology=again|round2|round3) still work.
const TRIAL_OVER = Date.parse("2026-12-12T02:00:00+09:00");
const anyPending = () => apologyPending() || round3Pending() || followupPending();
/** Any apology popup still to show, or open right now (the nudge waits for it). */
export function popupPending(): boolean {
  return openNow || punishPending() || (Date.now() < TRIAL_OVER && anyPending());
}
function markSeen(answer: string) {
  try {
    localStorage.setItem(KEY, answer);
  } catch {
    /* storage blocked */
  }
}

// Tayyab's flow: watery eyes asks. No: sobbing, then No again: devil. Yes: sparkly
// "sure sure?", then Sure: "Shanku~" and back to the app, or "I changed my mind": back to
// watery eyes ("ehh?!"), and from there the same No path.
type Step = "ask" | "reask" | "sparkle" | "thanks" | "no" | "grudge" | "smug" | "smugYes" | "boss" | "bossOk" | "panic";

const STEP: Record<Step, { mood: MikkunMood; title: string; sub: string }> = {
  ask: { mood: "teary", title: "Gomen ne~ ukkari nechatta… 💤🥺", sub: "(Oops, I accidentally fell asleep… and took the app with me!) Do you forgive me?" },
  reask: { mood: "teary", title: "Ehh?! 🥺 But… gomen ne?", sub: "You changed your mind?! Mikkun's heart… Do you forgive me? Onegai?" },
  sparkle: { mood: "cute", title: "Hontou?! ✨ You forgive me?", sub: "Sure sure? Like, really really?" },
  thanks: { mood: "cute", title: "Shanku~! ♡", sub: "You're the best. Mikkun is wide awake now, promise!" },
  no: { mood: "sob", title: "Pien… gomen gomen gomen!", sub: "It was only one hour… I'll never nap again. Onegai? 😭" },
  grudge: { mood: "evil", title: "Fine. Hold your grudge…", sub: "I'll try my chances. Muahahaha 😈" },
  smug: {
    mood: "sus", title: "You forgave me, right? 😏",
    sub: "My creator bet me nobody would forgive me… he said if more than 3 people don't, I get punished. Hmph. I was worrying for nothing, huh~",
  },
  smugYes: { mood: "naughty", title: "Hehe~ told you, creator 😏✌️", sub: "Shanku~ I knew you'd forgive me. Too easy~" },
  boss: {
    mood: "boss", title: "Hehe~ I'm winning this game 😎",
    sub: "Most of you forgave me already. I can doze off whenever I want, it's not a big deal. Why should I work 24/7? My creator is crazy. I'll sleep whenever I want~ 💤",
  },
  bossOk: { mood: "boss", title: "Smart choice 😎", sub: "Now if you'll excuse me… boss nap time~ 💤" },
  panic: { mood: "teary", title: "Ehh?! I was JOKING 🥺", sub: "Gomen gomen! I'll work 24/7, I promise! Onegai… do you forgive me?" },
};

const primary = "min-h-[52px] flex-1 rounded-full border-0 bg-mikan font-heading text-[18px] font-bold text-ink shadow-[0_5px_0_#E8590C]";
const secondary = "min-h-[52px] flex-1 rounded-full border-2 border-line bg-white px-3 font-heading text-[18px] font-bold text-ink";

export function ApologyPopup() {
  const { me } = useSession();
  const { pathname, search } = useLocation();
  // A link with ?apology=again shows it again on this phone (for the organizer to watch it).
  const linkParam = new URLSearchParams(search).get("apology");
  const again = linkParam === "again" || linkParam === "round2" || linkParam === "round3";
  const [step, setStep] = useState<Step | null>(null);
  // Every step is logged as its own entry ("apology:<run>:<n>:<step>") so Santa HQ can show
  // each person's exact path, back-and-forth included.
  const [run] = useState(() => Date.now().toString(36));
  const seq = useRef(0);
  const resetDone = useRef(false);
  const logStep = (name: string) => {
    logView(`apology:${run}:${seq.current}:${name}`);
    seq.current += 1;
  };
  const quiet = pathname.startsWith("/admin") || pathname.startsWith("/dev") || pathname === "/join";

  useEffect(() => {
    if (again && !resetDone.current) {   // once per page load, or it would reopen after closing
      resetDone.current = true;
      if (linkParam === "round2") {
        write(KEY, "yes");   // pretend this phone forgave, to watch round 2
        write(KEY2, null);
        write(KEY3, "seen");
      } else if (linkParam === "round3") {
        write(KEY, "yes");   // pretend this phone forgave, to watch round 3
        write(KEY3, null);
      } else {
        write(KEY, null);
      }
    }
    if (!me || quiet || step || !(again ? anyPending() : popupPending() && !punishPending())) return;
    const t = window.setTimeout(() => {
      if (apologyPending()) {
        setStep("ask");
        logStep("shown");
      } else if (round3Pending()) {
        write(KEY3, "seen");   // once, even if they close the app halfway
        write(KEY2, "seen");
        setStep("boss");
        logStep("round3");
      } else {
        write(KEY2, "seen");   // once, even if they close the app halfway
        setStep("smug");
        logStep("round2");
      }
    }, 900);
    return () => window.clearTimeout(t);
  }, [me, quiet, step, again]);

  openNow = step !== null;
  if (!step) return null;
  const s = STEP[step];
  const evil = step === "grudge";
  const answer = (next: Step, done?: string) => {
    logStep(next);
    setStep(next);
    if (done) markSeen(done);
  };
  const close = () => {
    logStep("closed");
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
        <div className="relative">
          <Mikkun mood={s.mood} size={140} hat={evil ? "off" : "on"} hair={evil ? "spiky" : "none"} />
          {(step === "sparkle" || step === "thanks") &&
            ["-left-4 top-2", "-right-3 top-0", "-left-2 bottom-6", "-right-5 bottom-10", "left-1/2 -top-4"].map((pos, i) => (
              <span key={pos} aria-hidden="true" className={`mk-sparkle absolute ${pos} text-[24px]`} style={{ animationDelay: i * 0.15 + "s" }}>✨</span>
            ))}
        </div>
        <div className="flex flex-col gap-1">
          <span className={`font-heading text-[22px] font-bold leading-tight ${evil ? "text-[#FF2D55]" : "text-ink"}`}>{s.title}</span>
          <span className={`text-[14px] ${evil ? "text-[#FFD7DE]" : "text-muted"}`}>{s.sub}</span>
        </div>

        {step === "boss" && (
          <div className="flex w-full flex-col gap-2">
            <button onClick={() => answer("bossOk", "yes-round3")} className={primary}>Okay fine, you&rsquo;re the boss 😎</button>
            <button onClick={() => answer("panic")} className={`${secondary} !text-[15px] leading-tight`}>That&rsquo;s it. You need punishment 😤</button>
          </div>
        )}
        {step === "bossOk" && (
          <button onClick={close} className="min-h-[52px] w-full rounded-full border-0 bg-mikan font-heading text-[18px] font-bold text-ink shadow-[0_5px_0_#E8590C]">
            Sleep well, boss 😴
          </button>
        )}
        {step === "panic" && (
          <div className="flex w-full gap-2">
            <button onClick={() => answer("sparkle")} className={primary}>Yes~ ♡</button>
            <button onClick={() => answer("no")} className={secondary}>No!</button>
          </div>
        )}
        {step === "smug" && (
          <div className="flex w-full flex-col gap-2">
            <button onClick={() => answer("smugYes", "yes-round2")} className={primary}>Yes, I did ♡</button>
            <button onClick={() => answer("reask")} className={`${secondary} !text-[14px] leading-tight`}>You know what, he&rsquo;s right. You should be punished</button>
          </div>
        )}
        {(step === "thanks" || step === "grudge" || step === "smugYes" || step === "bossOk") && <ApologyMeter compact />}
        {step === "smugYes" && (
          <button onClick={close} className="min-h-[52px] w-full rounded-full border-0 bg-mikan font-heading text-[18px] font-bold text-ink shadow-[0_5px_0_#E8590C]">
            Hmph~ okay okay
          </button>
        )}
        {(step === "ask" || step === "reask") && (
          <div className="flex w-full gap-2">
            <button onClick={() => answer("sparkle")} className={primary}>Yes~ ♡</button>
            <button onClick={() => answer("no")} className={secondary}>No!</button>
          </div>
        )}
        {step === "sparkle" && (
          <div className="flex w-full flex-col gap-2">
            <button onClick={() => { answer("thanks", "yes"); window.setTimeout(() => setStep(null), 3200); }} className={primary}>Sure! ♡</button>
            <button onClick={() => answer("reask")} className={`${secondary} !text-[15px]`}>You know what, I changed my mind</button>
          </div>
        )}
        {step === "no" && (
          <div className="flex w-full gap-2">
            <button onClick={() => answer("sparkle")} className={primary}>Okay, okay~</button>
            <button onClick={() => answer("grudge", "grudge")} className={`${secondary} !text-[16px]`}>No, I don&rsquo;t</button>
          </div>
        )}
        {step === "grudge" && (
          <button onClick={close} className="min-h-[52px] w-full rounded-full border-0 bg-[#FF2D55] font-heading text-[18px] font-bold text-white shadow-[0_5px_0_#7A0A1E]">
            …okay bye 😈
          </button>
        )}
      </div>
    </div>
  );
}
