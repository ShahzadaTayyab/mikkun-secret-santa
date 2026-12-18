import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Poster } from "./Poster";
import {
  EvilFlipLayers,
  EvilShout,
  FlipMikkunFrame,
  Mikkun,
  MIKKUN_MOODS,
  unlockAudio,
  useEvilFlip,
  type MikkunHair,
  type MikkunHat,
  type MikkunMood,
  type MikkunOutfit,
} from "../components/mikkun";

// Dev page (#/dev/mikkun): every mood and outfit, plus the evil flip as in design/screens/Transform.dc.html.
export function MikkunLab() {
  const [params] = useSearchParams();
  const poster = params.get("poster");
  if (poster === "og" || poster === "story" || poster === "icon" || poster === "moods" || poster === "punish" || poster === "yuzu" || poster === "drawdone" || poster === "comeback") return <Poster kind={poster} />;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 pb-16 pt-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className="m-0 font-heading text-[28px] font-bold">Mikkun lab</h1>
        <Link to="/" className="font-heading text-[15px] font-semibold text-ink">Home</Link>
      </header>
      <FlipDemo />
      <Playground />
      <MoodGrid />
    </main>
  );
}

const LINES = {
  idle: ["Hehe~ I’m totally harmless.", "Press the button. Go on."],
  turn: ["W-wait…", "Head jerk, hat pops off, 3 hairs spring up."],
  evil: ["Santa clocked out. I’m in charge now.", "Naughty list: YOU."],
  after: ["…jk ♡", "Hat back on, like nothing happened."],
} as const;

const BEATS = [
  ["0.0s", "Cute Mikkun Claus."],
  ["0.0–0.9s", "Head jerk, hat pops off, 3 hairs spring up, cracks glow, red vignette."],
  ["0.9s", "White flash, 120 ms."],
  ["0.9–3.7s", 'Mikrampus: flames, glitch "HO HO HO", shake, bass drop + laugh.'],
  ["3.7s", 'Back to cute, hat on: "…jk ♡".'],
] as const;

function FlipDemo() {
  const [sound, setSound] = useState(true);
  const flip = useEvilFlip({ sound });
  const [line, sub] = LINES[flip.phase];
  const at = { idle: 0, turn: 1, evil: 3, after: 4 }[flip.phase];
  const canPlay = !flip.playing;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="m-0 font-heading text-[20px] font-semibold">useEvilFlip()</h2>
      <div
        className={`${flip.rootClass} ${flip.scary ? "bg-scary" : "bg-sweet"} relative mx-auto flex w-full max-w-[390px] flex-col gap-3 overflow-hidden rounded-[28px] border-2 border-line px-5 pb-5 pt-[18px]`}
        style={{ transition: "background .25s" }}
      >
        <EvilFlipLayers flip={flip} />
        <div className="relative z-[2]">
          <h3 className="m-0 font-heading text-[30px] font-bold leading-[1.1]">The evil flip</h3>
          <p className="m-0 mt-0.5 text-[13px] opacity-80">Short and punchy. Used for every punchline.</p>
        </div>
        <EvilShout flip={flip} />
        <FlipMikkunFrame flip={flip} size={230}>
          <Mikkun size={230} outfit="suit" {...flip.mikkun} />
        </FlipMikkunFrame>
        <div
          key={flip.phase}
          className="mk-rise relative z-[2] rounded-[22px] border-2 px-4 py-3.5 text-center"
          style={{ background: flip.evil ? "#1E0A0F" : "#FFFFFF", borderColor: flip.evil ? "#FF2D55" : "#FFC0D3" }}
        >
          <div className="font-heading text-[22px] font-semibold">{line}</div>
          <div className="mt-0.5 text-[12px] opacity-80">{sub}</div>
        </div>
        <button
          className="btn-pill relative z-[2]"
          style={{ ["--btn-bg" as string]: flip.evil ? "#FF2D55" : "#FF8A1F", ["--btn-shadow" as string]: flip.evil ? "#8A0A1E" : "#E8590C" }}
          onClick={() => {
            unlockAudio();
            if (canPlay) flip.play("NAUGHTY LIST");
          }}
        >
          {canPlay ? "Trigger the flip" : "Hold on…"}
        </button>
        <div className="relative z-[2] mt-1 flex flex-col gap-1.5 rounded-[18px] bg-white/90 px-3.5 py-3 text-ink">
          <span className="text-[13px] font-extrabold">Timing for the build</span>
          {BEATS.map(([t, what], i) => (
            <div key={t} className="flex items-baseline gap-2.5 text-[12px]" style={{ opacity: flip.phase === "idle" || flip.phase === "after" || i <= at ? 1 : 0.45 }}>
              <span className="w-[60px] flex-none font-terminal text-[#B3122E]">{t}</span>
              <span>{what}</span>
            </div>
          ))}
        </div>
      </div>
      <label className="mx-auto flex min-h-11 items-center gap-2 text-[14px] font-bold">
        <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} className="size-5" />
        Sound (bass drop + laugh)
      </label>
      <p className="m-0 text-center text-[12px] text-muted">
        The first flip on a device shouts “HO HO HO”; later ones use the step’s own shout (here “NAUGHTY LIST”).
      </p>
    </section>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly T[]; onChange: (v: T) => void }) {
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1 font-heading text-[14px] font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o}
            onClick={() => onChange(o)}
            aria-pressed={o === value}
            className="min-h-11 rounded-full border-2 px-3.5 font-heading text-[15px] font-semibold"
            style={{
              background: o === value ? "#FF8A1F" : "#FFFFFF",
              borderColor: o === value ? "#E8590C" : "#FFC0D3",
              color: "#3A2117",
            }}
          >
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Playground() {
  const [mood, setMood] = useState<MikkunMood>("cute");
  const [outfit, setOutfit] = useState<MikkunOutfit>("suit");
  const [hat, setHat] = useState<MikkunHat>("on");
  const [hair, setHair] = useState<MikkunHair>("none");
  const [motion, setMotion] = useState<"auto" | "on" | "off">("auto");
  const [size, setSize] = useState(220);
  const scary = mood === "evil";
  return (
    <section className="flex flex-col gap-3">
      <h2 className="m-0 font-heading text-[20px] font-semibold">&lt;Mikkun /&gt; props</h2>
      <div className={`${scary ? "bg-scary" : "bg-white/80"} flex justify-center overflow-hidden rounded-[28px] border-2 border-line py-10`}>
        <Mikkun mood={mood} outfit={outfit} hat={hat} hair={hair} size={size} animated={motion === "auto" ? undefined : motion === "on"} />
      </div>
      <Segmented label="mood" value={mood} options={MIKKUN_MOODS} onChange={setMood} />
      <Segmented label="outfit" value={outfit} options={["suit", "suitScarf", "none"] as const} onChange={setOutfit} />
      <Segmented label="hat" value={hat} options={["on", "off"] as const} onChange={setHat} />
      <Segmented label="hair (when the hat is off)" value={hair} options={["none", "flat", "spiky"] as const} onChange={setHair} />
      <Segmented label="animation" value={motion} options={["auto", "on", "off"] as const} onChange={setMotion} />
      <label className="flex min-h-11 items-center gap-3 font-heading text-[14px] font-semibold">
        size {size}px
        <input type="range" min={40} max={320} value={size} onChange={(e) => setSize(Number(e.target.value))} className="flex-1" />
      </label>
    </section>
  );
}

function MoodGrid() {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="m-0 font-heading text-[20px] font-semibold">All moods</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {MIKKUN_MOODS.map((m) => (
          <figure key={m} className={`${m === "evil" ? "bg-scary" : "bg-white/80"} m-0 flex flex-col items-center gap-1 rounded-[22px] border-2 border-line pb-2 pt-4`}>
            <Mikkun mood={m} size={120} />
            <figcaption className="font-heading text-[15px] font-semibold">{m}</figcaption>
          </figure>
        ))}
      </div>
      <h2 className="m-0 mt-2 font-heading text-[20px] font-semibold">Outfits</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ["suit", { outfit: "suit" }],
            ["suitScarf", { outfit: "suitScarf" }],
            ["none", { outfit: "none" }],
            ["Mikrampus", { outfit: "suit", mood: "evil", hair: "spiky" }],
          ] as const
        ).map(([name, p]) => (
          <figure key={name} className={`${name === "Mikrampus" ? "bg-scary" : "bg-white/80"} m-0 flex flex-col items-center gap-1 rounded-[22px] border-2 border-line pb-2 pt-4`}>
            <Mikkun size={120} {...p} />
            <figcaption className="font-heading text-[15px] font-semibold">{name}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
