import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Navigate, useNavigate } from "react-router";
import { useSession } from "../app/sessionContext";
import { EvilFlipLayers, EvilShout, FlipMikkunFrame, Mikkun, unlockAudio, useEvilFlip, type MikkunMood } from "../components/mikkun";
import { Menu, PillButton, Screen } from "../components/ui";
import { api, type DealOutcome } from "../lib/api";
import { errorCode, friendlyError } from "../lib/errors";
import { storage } from "../lib/storage";

// 4 Mikkun's secret deal (design/screens/Deal.dc.html). The prank: Mikkun offers to "rig"
// the draw, then flips evil and does the opposite. Every finished run is saved
// (finish_deal_run: outcome, target, every screen and answer, start time) and the
// latest run sets the nudge: "pick them" 0.5, "hate them" 2, skip or fully random none.
// A run that can't be saved waits on the phone and is sent again (never lost).

type Step = "open" | "pickList" | "rig" | "tempt" | "sure" | "hate" | "why" | "amends" | "end" | "pickTroll" | "gotcha" | "pickFor";
type Person = { id: string; name: string };
type Run = { outcome: DealOutcome; target: string | null; path: string[]; startedAt: string };
type SaveState = "idle" | "saving" | "saved" | "error";

const MOODS: Record<Step, MikkunMood> = {
  open: "naughty", pickList: "naughty", rig: "naughty", tempt: "sus", sure: "teary", hate: "sus",
  why: "why", amends: "cute", end: "cute", pickTroll: "evil", gotcha: "evil", pickFor: "evil",
};
const SEE_YOU = "See you on draw night.";
const WHY_SPOTS = [
  [6, 14, -8, 18], [58, 10, 6, 22], [30, 24, -4, 16], [70, 30, 10, 20], [4, 40, 5, 24],
  [52, 44, -10, 18], [18, 56, 8, 20], [64, 60, -6, 26], [36, 70, 4, 16], [8, 78, -12, 22],
  [60, 80, 9, 18], [40, 6, -3, 20], [76, 50, -8, 16], [26, 88, 6, 24],
];

const runKey = (pid: string) => "deal-run-" + pid;
function loadPending(pid: string): Run | null {
  try {
    return JSON.parse(storage.get(runKey(pid)) ?? "null") as Run | null;
  } catch {
    return null;
  }
}

export function Deal() {
  const { me, pub, refresh } = useSession();
  const navigate = useNavigate();
  const pid = me?.id ?? "anon";
  const others = useMemo<Person[]>(
    () => (pub?.roster ?? []).filter((p) => p.id !== me?.id).map((p) => ({ id: p.id, name: p.first_name })),
    [pub, me],
  );

  const [step, setStep] = useState<Step>("open");
  const [person, setPerson] = useState<Person | null>(null);
  const [used, setUsed] = useState<string[]>([]);
  const [tried, setTried] = useState(0);
  const [pct, setPct] = useState(0);
  const [end, setEnd] = useState<[string, string]>(["", ""]);
  const [save, setSave] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  // Dec 6 (Tayyab): no Skip for players, and at least 2 rounds. Round 2 starts by itself on
  // the branch round 1 didn't take ("let me pick" then "what about…?", or the other way).
  const [round, setRound] = useState(1);
  const [firstBranch, setFirstBranch] = useState<"pick" | "random" | null>(null);
  const round2Timer = useRef<number | undefined>(undefined);

  const path = useRef<string[]>(["open"]);
  const startedAt = useRef(new Date().toISOString());
  const result = useRef<{ outcome: DealOutcome; target: string | null }>({ outcome: "skip", target: null });
  const afterFlip = useRef<(() => void) | null>(null);
  const rigTimer = useRef<number | undefined>(undefined);
  const later = useRef<number | undefined>(undefined);

  const flip = useEvilFlip({
    onDone: () => {
      const next = afterFlip.current;
      afterFlip.current = null;
      next?.();
    },
  });

  const mark = (s: string) => {
    path.current = [...path.current, s].slice(-120);
  };
  const go = (s: Step) => {
    mark(s);
    setStep(s);
  };
  const goEvil = (evilStep: Step, shout: string, then: () => void) => {
    mark(evilStep);
    setStep(evilStep);
    afterFlip.current = then;
    flip.play(shout);
  };
  const pickRandom = (avoid: string[]): Person | null => {
    if (!others.length) return null;
    const pool = others.filter((p) => !avoid.includes(p.id));
    const list = pool.length ? pool : others;
    return list[Math.floor(Math.random() * list.length)];
  };

  /** Sends the run. On a bad connection it stays on the phone and can be retried. */
  const send = useCallback(
    async (run: Run) => {
      setSave("saving");
      setSaveError(null);
      try {
        await api.finishDealRun({ outcome: run.outcome, targetId: run.target, path: run.path, startedAt: run.startedAt });
        storage.set(runKey(pid), null);
        setSave("saved");
        void refresh();
      } catch (e) {
        const code = errorCode(e);
        if (code === "locked_after_draw" || code === "bad_target" || code === "bad_outcome") {
          storage.set(runKey(pid), null);   // can never be saved: don't retry forever
          setSave("saved");
          setSaveError(friendlyError(e));
          void refresh();
          return;
        }
        setSave("error");
        setSaveError(friendlyError(e));
      }
    },
    [pid, refresh],
  );

  const finish = (a: string, b: string) => {
    window.clearInterval(rigTimer.current);
    window.clearTimeout(later.current);
    mark("end");
    setEnd([a, b]);
    setStep("end");
    const run: Run = { ...result.current, path: path.current, startedAt: startedAt.current };
    storage.set(runKey(pid), JSON.stringify(run));
    void send(run);
  };

  // A run from last time that never reached the server goes out now.
  useEffect(() => {
    const pending = loadPending(pid);
    if (pending) void send(pending);
  }, [pid, send]);

  useEffect(
    () => () => {
      window.clearInterval(rigTimer.current);
      window.clearTimeout(later.current);
    },
    [],
  );

  const tempt = (p: Person, nextUsed: string[], n: number) => {
    setPerson(p);
    setUsed(nextUsed);
    setTried(n);
    go("tempt");
    mark("tempt:" + p.name);
  };

  const reset = () => {
    window.clearInterval(rigTimer.current);
    window.clearTimeout(later.current);
    window.clearTimeout(round2Timer.current);
    afterFlip.current = null;
    flip.reset();
    path.current = ["open"];
    startedAt.current = new Date().toISOString();
    result.current = { outcome: "skip", target: null };
    setStep("open");
    setPerson(null);
    setUsed([]);
    setTried(0);
    setPct(0);
    setSave("idle");
    setSaveError(null);
  };
  /** Play again (after round 2): a fresh round from the start. */
  const restart = () => {
    reset();
    setRound((r) => r + 1);
  };
  /** Round 2: straight into the branch round 1 didn't take. */
  const startRound2 = () => {
    reset();
    setRound(2);
    mark("round2");
    if (firstBranch === "random") {
      path.current = ["open", "round2", "pickList"];
      setStep("pickList");
    } else {
      path.current = ["open", "round2", "random"];
      const p = pickRandom([]);
      if (!p) return finish("Fine, fine. Fully random it is…", "Probably.");
      tempt(p, [p.id], 1);
    }
  };

  // Round 1 saved: Mikkun starts round 2 by himself after a moment.
  useEffect(() => {
    if (step !== "end" || round !== 1 || save !== "saved") return;
    round2Timer.current = window.setTimeout(() => startRound2(), 3500);
    return () => window.clearTimeout(round2Timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, round, save]);


  const a = {
    choosePick: () => {
      unlockAudio();
      if (round === 1) setFirstBranch("pick");
      go("pickList");
    },
    chooseRandom: () => {
      unlockAudio();
      if (round === 1) setFirstBranch("random");
      mark("random");
      const p = pickRandom([]);
      if (!p) return finish("Fine, fine. Fully random it is…", "Probably.");
      tempt(p, [p.id], 1);
    },
    pick: (p: Person) => {
      unlockAudio();
      setPerson(p);
      mark("pick:" + p.name);
      go("rig");
      let n = 0;
      setPct(0);
      window.clearInterval(rigTimer.current);
      rigTimer.current = window.setInterval(() => {
        n = Math.min(99, n + 3 + Math.floor(Math.random() * 9));
        setPct(n);
        if (n >= 99) {
          window.clearInterval(rigTimer.current);
          later.current = window.setTimeout(() => {
            result.current = { outcome: "pick", target: p.id };
            goEvil("pickTroll", "HAHAHA", () => finish("…jk ♡ Or am I?", SEE_YOU));
          }, 450);
        }
      }, 110);
    },
    temptYes: () => {
      mark("yes");
      result.current = { outcome: "pick", target: person!.id };
      goEvil("gotcha", "GOTCHA", () => finish("…kidding~ ♡", SEE_YOU));
    },
    temptNo: () => {
      mark("no");
      go("sure");
    },
    sureYes: () => {
      mark("maybe-i-do");
      result.current = { outcome: "pick", target: person!.id };
      goEvil("gotcha", "GOTCHA", () => finish("Called it. So obvious ♡", SEE_YOU));
    },
    sureNo: () => {
      mark("still-no");
      go("hate");
    },
    hateNo: () => {
      mark("no");
      go("why");
    },
    hateYes: () => {
      mark("maybe");
      result.current = { outcome: "hate", target: person!.id };
      goEvil("pickFor", "DECIDED", () => go("amends"));
    },
    whyStop: () => {
      mark("stop");
      if (tried < 3) {
        const p = pickRandom(used);
        if (!p) return finish("Fine, fine. Fully random it is…", "Probably.");
        tempt(p, [...used, p.id], tried + 1);
      } else {
        result.current = { outcome: "skip", target: null };
        finish("Fine, fine. Fully random it is…", "Probably.");
      }
    },
    amendsDone: () => {
      mark("said-it");
      finish("Good. Mikkun is a little teary now.", "Arigatou. Are you crying too?");
    },
  };

  if (me?.drawn) return <Navigate to="/box" replace />;

  const name = person?.name ?? "";
  const evilCard = flip.evil;
  const showStep = !flip.playing;
  const mood = flip.playing ? flip.mikkun.mood : MOODS[step];

  return (
    <Screen
      className={`gap-2.5 ${flip.rootClass}`}
      style={{
        color: flip.scary ? "#FFD7DE" : undefined,
        background: flip.scary ? "radial-gradient(circle at 50% 32%, #5A0A16 0%, #12060A 68%)" : undefined,
      }}
    >
      <EvilFlipLayers flip={flip} />

      <div className="relative z-[6] flex items-center justify-between">
        <span
          className="rounded-full border-2 px-3 py-1.5 text-[12px] font-extrabold"
          style={{ background: flip.scary ? "#1E0A0F" : "#FFFFFF", borderColor: flip.scary ? "#FF2D55" : "#FFC0D3" }}
        >
          Mikkun&rsquo;s secret deal
        </span>
        <div className="flex items-center gap-1">
          {round > 1 && step !== "end" && (
            <span className="rounded-full bg-ink px-2.5 py-1 text-[11px] font-extrabold text-bg">Round {round}</span>
          )}
          <Menu dark={flip.scary} />
        </div>
      </div>

      <EvilShout flip={flip} />

      <FlipMikkunFrame flip={flip} size={210} bare>
        <Mikkun mood={mood} hat={flip.playing ? flip.mikkun.hat : "on"} hair="spiky" size={210} />
      </FlipMikkunFrame>

      {flip.turning && <Bubble center>Something is very wrong.</Bubble>}

      {evilCard && step === "pickTroll" && <EvilBubble sub="Muahahaha.">Noted. I&rsquo;ll try my VERY best to make sure you DON&rsquo;T get {name}.</EvilBubble>}
      {evilCard && step === "gotcha" && <EvilBubble sub="So predictable.">I&rsquo;ll make sure you DON&rsquo;T get {name}.</EvilBubble>}
      {evilCard && step === "pickFor" && <EvilBubble sub="Hahahahaha.">You know what? I&rsquo;ll pick {name} FOR you.</EvilBubble>}

      {showStep && step === "open" && (
        <Choices>
          <Bubble sub="Hehe~ just between us.">Psst… got anyone you&rsquo;re hoping for? I could rig it. Just for you. Nobody will know~</Bubble>
          <PillButton className="font-heading text-[20px]" onClick={a.choosePick}>Let me pick!</PillButton>
          <PillButton className="font-heading text-[20px]" bg="#FFFFFF" shadow="#FFC0D3" onClick={a.chooseRandom}>Nah, random is fine</PillButton>
        </Choices>
      )}

      {showStep && step === "pickList" && (
        <Choices>
          {round === 2 && firstBranch === "random" ? (
            <Bubble sub="Round 2. I won't tell. Pinky promise.">Okay okay, random was boring. Now YOU pick. Who are you hoping for? ♡</Bubble>
          ) : (
            <Bubble sub="I won't tell. Pinky promise.">Who? Whisper it to me ♡</Bubble>
          )}
          {others.length === 0 && <p className="m-0 text-center text-[14px] text-muted">Nobody else is here yet. Try again later~</p>}
          <div className="grid max-h-[40dvh] grid-cols-2 gap-2 overflow-y-auto">
            {others.map((p) => (
              <button
                key={p.id}
                onClick={() => a.pick(p)}
                className="min-h-[50px] break-words rounded-2xl border-2 border-line bg-white px-2 font-heading text-[19px] font-semibold text-ink"
              >
                {p.name}
              </button>
            ))}
          </div>
        </Choices>
      )}

      {showStep && step === "rig" && (
        <Choices>
          <Bubble sub="This is totally allowed.">Okay okay… leave it to me.</Bubble>
          <div className="flex flex-col gap-1.5 rounded-[18px] bg-[#12060A] px-4 py-3.5 font-terminal text-[15px] text-[#3EF0FF]">
            <span>&gt; hacking the draw…</span>
            <span>&gt; target: {name}</span>
            <span>
              &gt; rigging… {pct}%<span className="mk-cursor">_</span>
            </span>
            <div className="mt-1 h-3 overflow-hidden rounded-md bg-[#2A1016]">
              <div className="h-3 bg-mikan" style={{ width: pct + "%" }} />
            </div>
            <span className="text-[12px] text-[#FF9AAD]">&gt; do not tell HR</span>
          </div>
        </Choices>
      )}

      {showStep && step === "tempt" && (
        <Choices>
          <div className="mk-rise flex items-start gap-2 rounded-[22px] border-2 border-line bg-white px-4 py-3.5">
            <div className="flex-1">
              <div className="font-heading text-[24px] font-semibold">{round === 2 && tried === 1 ? `Wait wait… but what about ${name}?` : `Hmm… what about ${name}?`}</div>
              <div className="text-[12px] text-muted">{round === 2 && tried === 1 ? "Round 2. Mikkun isn't done with you yet~" : "Think carefully."}</div>
            </div>
            <span className="text-[12px] font-extrabold text-muted">{tried} of 3</span>
          </div>
          <PillButton className="font-heading text-[20px]" onClick={a.temptYes}>Yes!</PillButton>
          <PillButton className="font-heading text-[20px]" bg="#FFFFFF" shadow="#FFC0D3" onClick={a.temptNo}>Nope</PillButton>
        </Choices>
      )}

      {showStep && step === "sure" && (
        <Choices>
          <Bubble sub="Last chance~">Are you sure you don&rsquo;t want to pick {name}?</Bubble>
          <PillButton className="font-heading text-[20px]" onClick={a.sureYes}>…okay, maybe I do</PillButton>
          <PillButton className="font-heading text-[20px]" bg="#FFFFFF" shadow="#FFC0D3" onClick={a.sureNo}>Still no</PillButton>
        </Choices>
      )}

      {showStep && step === "hate" && (
        <Choices>
          <Bubble sub="You can tell Mikkun." line="#8A4B35">Do you… secretly hate them?</Bubble>
          <PillButton className="font-heading text-[20px]" onClick={a.hateNo}>No!!</PillButton>
          <PillButton className="font-heading text-[20px]" bg="#FFFFFF" shadow="#FFC0D3" onClick={a.hateYes}>…maybe</PillButton>
        </Choices>
      )}

      {showStep && step === "why" && (
        <>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[5]">
            {WHY_SPOTS.map(([x, y, r, size], i) => (
              <span key={i} className="absolute" style={{ left: x + "%", top: y + "%", transform: `rotate(${r}deg)` }}>
                <span
                  className="mk-pop whitespace-nowrap rounded-[14px] border-2 border-strawberry bg-white px-2.5 py-1 font-heading font-bold text-strawberry shadow-[0_4px_10px_rgba(255,79,123,0.25)]"
                  style={{ animationDelay: (i * 0.09).toFixed(2) + "s", fontSize: size }}
                >
                  {i % 3 === 1 ? "NANI?!" : "WHY?"}
                </span>
              </span>
            ))}
          </div>
          <Choices>
            <Bubble sub="Nani?! Nani?!" line="#FF4F7B">Then WHY? Why? Why why why?</Bubble>
            <PillButton className="font-heading text-[22px]" bg="#FF4F7B" shadow="#D63462" onClick={a.whyStop}>STOP!!</PillButton>
          </Choices>
        </>
      )}

      {showStep && step === "amends" && (
        <Choices>
          <Bubble sub="Mikkun is listening.">Time to make up! Say one nice thing about {name}. Out loud. Right now.</Bubble>
          <PillButton className="font-heading text-[20px]" onClick={a.amendsDone}>I said it</PillButton>
        </Choices>
      )}

      {showStep && step === "end" && (
        <Choices>
          <Bubble sub={end[1]}>{end[0]}</Bubble>
          {save === "error" ? (
            <PillButton className="font-heading text-[20px]" bg="#FF4F7B" shadow="#D63462" sub={saveError ?? undefined} onClick={() => { const r = loadPending(pid); if (r) void send(r); }}>
              Not saved, tap to retry
            </PillButton>
          ) : round === 1 ? (
            <PillButton className="font-heading text-[20px]" busy={save === "saving"} disabled={save !== "saved"} sub="Mikkun isn't done with you yet~" onClick={startRound2}>
              Round 2 →
            </PillButton>
          ) : (
            <PillButton className="font-heading text-[20px]" busy={save === "saving"} disabled={save !== "saved"} onClick={() => navigate("/waiting")}>
              To the waiting room
            </PillButton>
          )}
          {saveError && save === "saved" && <p className="m-0 text-center text-[12px] text-muted">{saveError}</p>}
          {round > 1 && (
            <button onClick={restart} className="min-h-12 rounded-full border-2 border-line bg-white text-[15px] font-extrabold text-ink">
              Play again
            </button>
          )}
        </Choices>
      )}

      <p className="relative z-[6] m-0 mt-auto text-center text-[11px] font-bold opacity-75">
        Fine print: your final answer can nudge the odds a tiny bit. Mikkun saves your answers, and the organizer can see them. Wiped 14 days after exchange day.
      </p>
    </Screen>
  );
}

function Choices({ children }: { children: ReactNode }) {
  return <div className="mk-rise relative z-[6] flex flex-col gap-3">{children}</div>;
}

function Bubble({ children, sub, line = "#FFC0D3", center }: { children: ReactNode; sub?: ReactNode; line?: string; center?: boolean }) {
  return (
    <div className={`mk-rise relative z-[6] rounded-[22px] border-2 bg-white px-4 py-3.5 text-ink ${center ? "text-center" : ""}`} style={{ borderColor: line }}>
      <div className="font-heading text-[21px] font-semibold leading-[1.3]">{children}</div>
      {sub && <div className="mt-1 text-[12px] text-muted">{sub}</div>}
    </div>
  );
}

function EvilBubble({ children, sub }: { children: ReactNode; sub: string }) {
  return (
    <div className="mk-rise relative z-[6] rounded-[22px] border-2 border-blood bg-[#1E0A0F] px-4 py-3.5">
      <div className="font-heading text-[21px] font-semibold leading-[1.3] text-[#FFD7DE]">{children}</div>
      <div className="mt-1 text-[12px] text-[#FF9AAD]">{sub}</div>
    </div>
  );
}
