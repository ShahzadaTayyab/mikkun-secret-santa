import { useEffect, useState } from "react";
import { serverNow, useSession } from "../app/sessionContext";
import {
  EvilFlipLayers,
  EvilShout,
  FlipMikkunFrame,
  Mikkun,
  unlockAudio,
  useEvilFlip,
  type MikkunMood,
} from "../components/mikkun";
import { Menu, PillLink, Screen } from "../components/ui";
import { countdown, longDay, weekday } from "../lib/time";

// 1 Teaser (design/screens/Teaser.dc.html): Mikkun naps in a kotatsu. Tap him 5 times and he flips evil.
// Dec 5 (Tayyab): a funnier 5-tap story, with cute romaji for the team. Asleep, sleep-talking,
// shocked, "yamete!", crying, then the evil flip, then he pouts and says what to do today.
// It's also the landing page while registration is open (Home.tsx).
const SCARY_BG = "radial-gradient(circle at 50% 30%, #4A0812 0%, #12060A 70%)";

/** What Mikkun says at each tap (0 = asleep, 5 = after the flip). */
const STORY: { mood: MikkunMood; top: string; sub: string; egg: string }[] = [
  { mood: "sleep", top: "Zzz… mikan mochi…", sub: "Mikkun is napping in the kotatsu", egg: "Go on~ he won't mind. Probably." },
  { mood: "sus", top: "Nemui… ato gofun…", sub: "(5 more minutes…) he's sleep-talking", egg: "Daijoubu, daijoubu~ keep going" },
  { mood: "why", top: "Eh?! Uso! Who poked me?!", sub: "He's awake. Kinda.", egg: "He's fine. Totally fine. Again!" },
  { mood: "strain", top: "Mou~ yamete yo!", sub: "Dame dame! I was dreaming of mochi!", egg: "Ehehe… don't stop now" },
  { mood: "teary", top: "Itai… onegai, stop…", sub: "Pien… he's actually crying", egg: "Just one more. It's okay, trust me~" },
  { mood: "sorry", top: "I told you to stop teasing me!", sub: "Hmph. Baka~ …but since you're up:", egg: "…okay, that one's on you. Gomen ne~" },
];

export function Teaser() {
  const session = useSession();
  const { pub } = session;
  const [taps, setTaps] = useState(0);
  const [sound, setSound] = useState(true);
  const flip = useEvilFlip({ sound, onDone: () => setTaps(5) });
  const [now, setNow] = useState(() => serverNow(session));

  useEffect(() => {
    const t = window.setInterval(() => setNow(serverNow(session)), 1000);
    return () => window.clearInterval(t);
  }, [session]);

  const evil = flip.evil;
  const flipping = flip.playing;
  const step = STORY[Math.min(taps, 5)];
  const after = taps >= 5 && !flipping;

  const opensAt = pub?.registration_at ? new Date(pub.registration_at).getTime() : null;
  const open = pub && pub.stage !== "teaser";
  const left = opensAt ? opensAt - now : null;

  const tap = () => {
    unlockAudio();
    if (flipping) return;
    const n = taps >= 5 ? 1 : taps + 1;   // after the flip, start the story again
    setTaps(n);
    if (n >= 5) flip.play("STOP TEASING ME!!!", { always: true });
  };

  return (
    <Screen
      className={`${flip.rootClass} gap-4 pb-7 pt-5`}
      style={{ background: evil ? SCARY_BG : undefined, color: evil ? "#FFD7DE" : "#3A2117", transition: "background .25s" }}
    >
      <EvilFlipLayers flip={flip} />
      <div className="relative z-[4] flex items-center justify-between">
        <div className="flex flex-col leading-[1.05]">
          <span className="text-[12px] font-extrabold opacity-80">Mikkun&rsquo;s</span>
          <span className="font-heading text-[24px] font-bold">Secret Santa</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              unlockAudio();
              setSound((s) => !s);
            }}
            aria-pressed={sound}
            className="min-h-11 rounded-full border-2 border-line bg-white px-3 text-[13px] font-extrabold text-ink"
          >
            {sound ? "Sound on" : "Sound off"}
          </button>
          <Menu dark={evil} />
        </div>
      </div>

      <div className="relative h-[392px] flex-none">
        {flip.evil ? (
          <p className="mk-glitch absolute inset-x-0 top-1.5 z-[3] m-0 text-center font-evil text-[30px] leading-[1.15] text-blood" aria-live="assertive">
            STOP
            <br />
            TEASING ME!!!
          </p>
        ) : flipping ? (
          <div className="absolute inset-x-0 top-0 z-[3]">
            <EvilShout flip={flip} turnText="Ho… ho…" />
          </div>
        ) : (
          <div
            key={step.top}
            aria-live="polite"
            className="mk-rise absolute left-1/2 top-1.5 z-[3] w-max max-w-[min(330px,92vw)] -translate-x-1/2 rounded-[18px] border-2 border-line bg-white px-4 py-2 text-center"
          >
            <div className="text-[16px] font-extrabold leading-tight text-ink">{step.top}</div>
            <div className="text-[12px] text-muted">{step.sub}</div>
          </div>
        )}
        <button
          onClick={tap}
          aria-label="Tap Mikkun"
          className="absolute left-1/2 top-[70px] z-[1] size-[220px] -translate-x-1/2 border-0 bg-transparent p-0"
        >
          {flipping ? (
            <FlipMikkunFrame flip={flip} size={220} bare>
              <Mikkun size={220} {...flip.mikkun} />
            </FlipMikkunFrame>
          ) : (
            <Mikkun mood={step.mood} size={220} />
          )}
        </button>
        <Kotatsu />
      </div>

      <div
        className="flex flex-col items-center gap-0.5 rounded-[24px] border-2 px-5 py-[18px] text-center"
        style={{ background: evil ? "#1E0A0F" : "#FFFFFF", borderColor: evil ? "#FF2D55" : "#FFC0D3" }}
      >
        {open ? (
          <>
            <span className="text-[14px] font-extrabold">Registration is</span>
            <span className="font-heading text-[46px] font-bold leading-[1.1]">OPEN</span>
            <span className="text-[12px] opacity-80">Tap below to join</span>
          </>
        ) : (
          <>
            <span className="text-[14px] font-extrabold">Registration opens in</span>
            <span className="font-heading text-[46px] font-bold leading-[1.1] tabular-nums">
              {left !== null ? countdown(left) : "Soon"}
            </span>
            <span className="text-[12px] opacity-80">{longDay(pub?.registration_at)}</span>
          </>
        )}
      </div>

      {after && <TodayCard open={Boolean(open)} />}

      <div className="flex flex-col items-center gap-2">
        <span className="text-[15px] font-extrabold">{after ? "Tap him again… if you dare" : "Tap Mikkun 5 times…"}</span>
        <div className="flex gap-2" role="img" aria-label={`${taps} of 5 taps`}>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="size-3.5 rounded-full border-2 border-mikan" style={{ background: evil || i < taps ? "#FF8A1F" : "#FFFFFF" }} />
          ))}
        </div>
        <span key={taps} className="mk-fade-swap text-[13px] italic opacity-60">{step.egg}</span>
      </div>

      <PillLink to="/join" className="mt-auto text-[17px]" sub={open ? "New? Type your name. Back? Tap it." : `Opens ${weekday(pub?.registration_at) || "soon"}`}>
        {open ? "Join now" : "Peek at registration"}
      </PillLink>
    </Screen>
  );
}

/** After the flip: Mikkun calms down and says what to do today. */
function TodayCard({ open }: { open: boolean }) {
  return (
    <div className="mk-rise flex flex-col gap-1.5 rounded-[24px] border-2 border-mikan bg-[#FFF8EE] px-5 py-4">
      <span className="font-heading text-[19px] font-bold">{open ? "Today's mission~" : "When it opens~"}</span>
      <ol className="m-0 flex list-none flex-col gap-1 p-0 text-[14px]">
        <li><span className="font-extrabold text-mikan-shadow">1.</span> Join: type your first name, pick a 4-digit PIN</li>
        <li><span className="font-extrabold text-mikan-shadow">2.</span> Add 3 to 5 wishes, ¥3,000 max each</li>
        <li><span className="font-extrabold text-mikan-shadow">3.</span> Then Mikkun has a secret deal for you… ehehe</li>
      </ol>
      <span className="text-[12px] text-muted">Takes 2 minutes. Onegai shimasu~</span>
    </div>
  );
}

function Kotatsu() {
  return (
    <svg viewBox="0 0 390 180" width="390" height="180" aria-hidden="true" className="absolute left-1/2 top-[222px] z-[2] -translate-x-1/2 overflow-visible">
      <defs>
        <pattern id="mk-quilt" width="28" height="28" patternUnits="userSpaceOnUse">
          <rect width="28" height="28" fill="#FF7FA3" />
          <rect width="14" height="14" fill="#FF9CB8" />
          <rect x="14" y="14" width="14" height="14" fill="#FF9CB8" />
        </pattern>
      </defs>
      <path d="M18 40 Q60 30 100 42 Q150 30 195 42 Q245 30 290 42 Q335 30 372 40 L390 180 L0 180 Z" fill="url(#mk-quilt)" />
      <path d="M18 40 Q60 30 100 42 Q150 30 195 42 Q245 30 290 42 Q335 30 372 40" fill="none" stroke="#E85A84" strokeWidth={3} />
      <rect x="34" y="8" width="322" height="26" rx="8" fill="#C27C45" />
      <rect x="34" y="26" width="322" height="8" rx="4" fill="#9C5A2C" />
      <rect x="34" y="8" width="322" height="5" rx="2.5" fill="#E2A066" />
      <circle cx="66" cy="-4" r="13" fill="#FF8A1F" />
      <circle cx="90" cy="-2" r="11" fill="#FF9A33" />
      <circle cx="78" cy="-20" r="11" fill="#FFA845" />
      <path d="M78 -31 q6 -6 12 -2" fill="none" stroke="#43B26B" strokeWidth={3} strokeLinecap="round" />
      <rect x="292" y="-18" width="30" height="26" rx="6" fill="#FFFFFF" stroke="#E85A84" strokeWidth={2} />
      <path d="M322 -10 q10 2 0 12" fill="none" stroke="#E85A84" strokeWidth={2.5} />
      <path d="M300 -26 q4 -6 0 -12 M310 -26 q4 -6 0 -12" fill="none" stroke="#D9B7C2" strokeWidth={2} strokeLinecap="round" />
    </svg>
  );
}
