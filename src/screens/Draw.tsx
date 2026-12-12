import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { serverNow, useSession } from "../app/sessionContext";
import { Mikkun } from "../components/mikkun";
import { Menu, PillButton, Screen } from "../components/ui";
import { useDrawLive, usePoll } from "../lib/live";
import { countdown, shortDateTime } from "../lib/time";
import { useYuzuMode } from "../lib/yuzuMode";
import { ProtestMikkun } from "../components/ProtestMikkun";

// 6 Draw night (design/screens/Draw.dc.html). A countdown synced to the server clock,
// face-down name chips spinning around a gift box, and "N online" from Realtime Presence.
// The organizer runs the draw in Santa HQ; it broadcasts "drawn" and every phone's box
// unlocks at the same moment. Polling get_public_state is the fallback (every 4 s near
// draw time, 30 s before that).

export function Draw() {
  const session = useSession();
  const { pub, me, refresh } = session;
  const navigate = useNavigate();
  const [now, setNow] = useState(() => serverNow(session));
  useEffect(() => {
    const t = window.setInterval(() => setNow(serverNow(session)), 250);
    return () => window.clearInterval(t);
  }, [session]);

  const drawn = Boolean(me?.drawn || pub?.drawn);
  const yuzu = useYuzuMode();
  const drawAt = pub?.draw_at ? new Date(pub.draw_at).getTime() : null;
  const msLeft = drawAt !== null ? drawAt - now : null;
  const near = msLeft === null || msLeft < 2 * 60_000;

  const poll = useCallback(() => void refresh(), [refresh]);
  usePoll(poll, near ? 4000 : 30000, !drawn);
  const { online } = useDrawLive(poll);

  // Buzz once when the box unlocks.
  const buzzed = useRef(drawn);
  useEffect(() => {
    if (drawn && !buzzed.current) {
      buzzed.current = true;
      navigator.vibrate?.([80, 60, 80, 60, 200]);
    }
  }, [drawn]);

  const roster = pub?.roster ?? [];
  const chips = Math.max(6, Math.min(16, roster.length || 12));
  const secs = msLeft !== null ? Math.ceil(msLeft / 1000) : null;
  // Big pulsing digit for the last 10 seconds, then a big "?" while Mikkun waits for the draw.
  const center = drawn ? "!" : secs !== null && secs <= 10 ? (secs > 0 ? String(secs) : "?") : null;

  let say: [string, string];
  if (yuzu) {   // Dec 12: Yuzu-kun runs draw night while Mikkun is suspended
    if (drawn) say = ["Done.", "Go open your box. Efficiently."];
    else if (secs !== null && secs <= 0) say = ["Shuffling.", "Waiting for the organizer to press the button."];
    else if (secs !== null && secs <= 10) say = ["Here we go.", "Focus, everyone."];
    else say = ["Not yet.", "Yuzu-kun starts on time. Exactly on time."];
  } else if (drawn) say = ["Yatta~!", "It's done. Go open your box!"];
  else if (secs !== null && secs <= 0) say = ["Shuffle shuffle…", "Waiting for the organizer to press the button."];
  else if (secs !== null && secs <= 10) say = ["Ikuyo~!", "Here we go!"];
  else say = ["Not yet~", "Mikkun is warming up his paws."];

  return (
    <Screen className="gap-3 text-[#FFE9EE]" style={{ background: "radial-gradient(circle at 50% 52%, #4A1424 0%, #1A0810 46%, #0B0407 80%)" }}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="m-0 font-heading text-[30px] font-bold leading-[1.1] text-white">Draw night</h1>
          <span className="text-[12px] text-[#FFB3C3]">{pub?.draw_at ? shortDateTime(pub.draw_at) : "Date coming soon"}</span>
        </div>
        <div className="flex items-center gap-1">
          {online !== null && online > 0 && (
            <span className="flex items-center gap-2 rounded-full border-[1.5px] border-white/25 bg-white/[0.08] px-3 py-2 text-[13px] font-extrabold">
              <span className="mk-live size-2.5 rounded-full bg-[#3BE08C]" />
              {online} online
            </span>
          )}
          <Menu dark />
        </div>
      </div>

      <div className="flex items-center justify-center gap-1.5">
        <Mikkun mood={drawn ? "cute" : secs !== null && secs <= 0 ? "naughty" : "cute"} size={96} />
        <div className="rounded-[18px] bg-white px-3.5 py-2 text-ink" aria-live="polite">
          <div className="font-heading text-[22px] font-bold">{say[0]}</div>
          <div className="text-[12px] text-muted">{say[1]}</div>
        </div>
        {yuzu && <ProtestMikkun width={54} className="self-end" />}
      </div>

      <div className="relative mx-auto size-[min(340px,86vw)] flex-none" role="img" aria-label="Face-down name cards spinning around a gift box">
        <div className="absolute inset-[12%] rounded-full" style={{ background: "radial-gradient(circle, rgba(255,200,120,0.28), transparent 70%)" }} />
        <div className={`${drawn ? "" : "mk-ring"} absolute inset-0`}>
          {Array.from({ length: chips }, (_, i) => {
            const t = (i / chips) * Math.PI * 2 - Math.PI / 2;
            return (
              <div key={i} className="absolute -ml-8 -mt-4 h-8 w-16" style={{ left: `${50 + 40 * Math.cos(t)}%`, top: `${50 + 40 * Math.sin(t)}%` }}>
                <div className={`${drawn ? "" : "mk-upright"} grid h-8 w-16 place-items-center rounded-full border-2 border-ribbon bg-mikan font-heading text-[18px] font-bold text-ink shadow-[0_0_14px_rgba(255,138,31,0.55)]`}>
                  ?
                </div>
              </div>
            );
          })}
        </div>
        <svg viewBox="0 0 160 150" aria-hidden="true" className="absolute left-[28%] top-[30%] w-[44%]">
          <rect x="16" y="52" width="128" height="94" rx="8" fill="#FF4F7B" />
          <g fill="#FFFFFF" opacity="0.35"><circle cx="34" cy="74" r="4" /><circle cx="120" cy="80" r="4" /><circle cx="44" cy="120" r="4" /><circle cx="114" cy="126" r="4" /></g>
          <rect x="70" y="52" width="20" height="94" fill="#FFD84D" />
          <rect x="8" y="32" width="144" height="26" rx="8" fill="#FF6B91" />
          <rect x="70" y="32" width="20" height="26" fill="#FFD84D" />
          <ellipse cx="62" cy="22" rx="17" ry="10" fill="#FFD84D" transform="rotate(-24 62 22)" />
          <ellipse cx="98" cy="22" rx="17" ry="10" fill="#FFD84D" transform="rotate(24 98 22)" />
          <circle cx="80" cy="28" r="8" fill="#F2B800" />
        </svg>
        {center ? (
          <div
            key={center}
            className="mk-count absolute inset-x-0 top-[33%] text-center font-heading text-[128px] font-bold leading-none text-white"
            style={{ textShadow: "0 6px 0 #B3122E, 0 0 40px rgba(255,216,77,0.9)" }}
          >
            {center}
          </div>
        ) : (
          <div className="absolute inset-x-0 top-[40%] text-center font-heading text-[clamp(30px,11vw,44px)] font-bold tabular-nums text-white" style={{ textShadow: "0 4px 0 #B3122E" }}>
            {secs === null ? "Soon" : secs > 0 ? countdown(msLeft!) : "?"}
          </div>
        )}
      </div>

      <p className="m-0 text-center font-heading text-[20px] font-semibold leading-[1.35]">
        Every name flips face-down and spins…
        <br />
        <span className="font-body text-[12px] font-bold text-[#FFB3C3]">One drops into your box. Everyone sees it at the same moment.</span>
      </p>
      <div className="flex justify-center gap-2.5 text-center text-[12px] text-[#FFB3C3]">
        <span className="rounded-xl border-[1.5px] border-dashed border-[#FFB3C3]/60 px-2.5 py-1.5">Never yourself</span>
        <span className="rounded-xl border-[1.5px] border-dashed border-[#FFB3C3]/60 px-2.5 py-1.5">Only you see your box</span>
      </div>

      <div className="mt-auto flex flex-col gap-2">
        <PillButton
          className="text-[17px]"
          bg="#FFD84D"
          shadow="#C9A21F"
          disabled={!drawn}
          sub={drawn ? "Tap, tap, tap" : `It unlocks the moment ${yuzu ? "Yuzu-kun" : "Mikkun"} draws`}
          onClick={() => navigate("/box")}
        >
          {drawn ? "Go open your box" : "Your box isn't ready yet"}
        </PillButton>
        {!drawn && (
          <Link to="/waiting" className="flex min-h-11 items-center justify-center text-[13px] font-extrabold text-[#FFB3C3]">
            Back to the waiting room
          </Link>
        )}
      </div>
    </Screen>
  );
}
