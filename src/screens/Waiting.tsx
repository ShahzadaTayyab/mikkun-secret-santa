import { ApologyMeter } from "../components/ApologyMeter";
import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router";
import { serverNow, useSession } from "../app/sessionContext";
import { Mikkun } from "../components/mikkun";
import { Menu, PillLink, Screen } from "../components/ui";
import { usePoll } from "../lib/live";
import { countdown, shortDateTime } from "../lib/time";
import { YUZU_IMG, useYuzuMode } from "../lib/yuzuMode";

// 5 Waiting room (design/screens/Waiting.dc.html). Everyone who's done (joined, 3+ wishlist
// items, deal finished or skipped) piles onto the kotatsu as a mikan. Counts down to draw
// night. Refreshes every 20 s, so the pile grows and the draw shows up by itself.

/** Mikan spots, bottom row first, sized so up to 40 fit on the kotatsu. */
function pileSpots(n: number): { x: number; y: number; r: number; size: number }[] {
  const size = n <= 9 ? 60 : n <= 20 ? 46 : 36;
  const width = 330;
  const perRow = Math.floor(width / (size * 0.95));
  const out: { x: number; y: number; r: number; size: number }[] = [];
  let row = 0;
  while (out.length < n) {
    const inRow = Math.max(1, Math.min(perRow - row, n - out.length));
    const rowW = inRow * size * 0.95;
    for (let i = 0; i < inRow; i++) {
      const k = out.length;
      out.push({
        x: (width - rowW) / 2 + i * size * 0.95 + 10,
        y: 200 - size + 6 - row * size * 0.78,
        r: ((k * 37) % 15) - 7,
        size,
      });
    }
    row++;
  }
  return out;
}

export function Waiting() {
  const session = useSession();
  const { pub, me, refresh } = session;
  const yuzu = useYuzuMode();   // Dec 12: Yuzu-kun in charge, the pile turns into yuzus
  const [now, setNow] = useState(() => serverNow(session));
  useEffect(() => {
    const t = window.setInterval(() => setNow(serverNow(session)), 1000);
    return () => window.clearInterval(t);
  }, [session]);
  const poll = useCallback(() => void refresh(), [refresh]);
  usePoll(poll, 20000);

  if (me?.drawn || pub?.drawn) return <Navigate to="/box" replace />;

  const roster = pub?.roster ?? [];
  const ready = roster.filter((p) => p.ready);
  const notReady = roster.filter((p) => !p.ready);
  const left = notReady.length;
  const drawAt = pub?.draw_at ? new Date(pub.draw_at).getTime() : null;
  const msLeft = drawAt !== null ? drawAt - now : null;
  const soon = msLeft !== null && msLeft < 10 * 60_000;
  // Dec 12: the timer counts to the wishlist close first, then to draw night.
  const closeAt = pub?.wishlist_close_at ? new Date(pub.wishlist_close_at).getTime() : null;
  const closing = closeAt !== null && now < closeAt;
  const timerMs = closing ? closeAt - now : msLeft;
  const spots = pileSpots(ready.length);

  return (
    <Screen className="gap-3.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="m-0 font-heading text-[30px] font-bold leading-[1.1]">Waiting room</h1>
          <span className="text-[12px] text-muted">Everyone&rsquo;s piling into the kotatsu</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="whitespace-nowrap rounded-full border-2 border-line bg-white px-3.5 py-2 text-[15px] font-extrabold">
            {ready.length} of {roster.length} in
          </span>
          <Menu />
        </div>
      </div>

      <ApologyMeter />

      <div className="flex items-center gap-1.5">
        <Mikkun mood={left ? "sus" : "cute"} size={104} />
        <div className="flex-1 rounded-[20px] border-2 border-line bg-white px-3.5 py-2.5">
          <div className="font-heading text-[20px] font-semibold">
            {yuzu ? (left ? `${left} more to go. Punctuality, please.` : "Everyone's in. Acceptable.") : left ? `${left} more to go… hurry up~` : "Everyone's in! Sugoi~"}
          </div>
          <div className="text-[12px] text-muted">{yuzu ? (left ? "Yuzu-kun is checking his watch." : "Draw night starts on time. Exactly on time.") : left ? "Mikkun is getting impatient." : "Now we just wait for draw night."}</div>
        </div>
      </div>

      <div className="relative h-[270px] flex-none" role="img" aria-label={`${ready.length} ${yuzu ? "yuzus" : "mikans"} piled on a kotatsu, one for each person who's ready`}>
        {spots.map((m, i) => (
          <div
            key={i}
            className="mk-bob absolute"
            style={{ left: m.x, top: m.y, width: m.size, height: m.size, animationDelay: ((i * 0.17) % 1.6).toFixed(2) + "s" }}
          >
            <svg viewBox="0 0 60 60" width={m.size} height={m.size} aria-hidden="true" style={{ transform: `rotate(${m.r}deg)` }}>
              <circle cx="30" cy="33" r="24" fill={yuzu ? (ready[i]?.id === me?.id ? "#F5C400" : "#FFD93B") : ready[i]?.id === me?.id ? "#FF7A0F" : "#FF8A1F"} />
              <ellipse cx="22" cy="24" rx="7" ry="4" fill="#FFFFFF" opacity="0.5" />
              <path d="M32 10 q8 -7 15 -1 q-7 6 -15 1 Z" fill="#43B26B" />
              <circle cx="23" cy="33" r="2.6" fill="#3A2117" />
              <circle cx="37" cy="33" r="2.6" fill="#3A2117" />
              <ellipse cx="18" cy="39" rx="4" ry="2.4" fill="#FF4F7B" opacity="0.45" />
              <ellipse cx="42" cy="39" rx="4" ry="2.4" fill="#FF4F7B" opacity="0.45" />
              <path d="M27 39 q3 3 6 0" fill="none" stroke="#3A2117" strokeWidth={1.8} strokeLinecap="round" />
            </svg>
          </div>
        ))}
        {yuzu && (
          <img src={YUZU_IMG("mikkun-beg")} alt="Mikkun, suspended, begging by the kotatsu" className="absolute -right-1 top-[150px] z-[1] w-[70px] rotate-[6deg]" />
        )}
        <div className="absolute inset-x-2.5 top-[200px] h-6 rounded-lg border-b-[7px] border-t-4 border-b-[#9C5A2C] border-t-[#E2A066] bg-[#C27C45]" />
        <div
          className="absolute -inset-x-2.5 top-[232px] h-[38px] rounded-t-[18px] border-t-[3px] border-t-[#E85A84]"
          style={{ background: "repeating-conic-gradient(#FF7FA3 0 25%, #FF9CB8 0 50%) 0 0 / 28px 28px" }}
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {ready.map((p) => {
          const mine = p.id === me?.id;
          return (
            <span
              key={p.id}
              className="rounded-full border-2 px-2.5 py-1 text-[13px] font-extrabold"
              style={{ background: mine ? "#FF8A1F" : "#FFFFFF", borderColor: mine ? "#E8590C" : "#FFC0D3" }}
            >
              {mine ? "You" : p.first_name} ✓
            </span>
          );
        })}
        {notReady.map((p) => (
          <span key={p.id} className="rounded-full border-2 border-[#E9B9C6] px-2.5 py-1 text-[13px] font-extrabold text-muted">
            {p.id === me?.id ? "You" : p.first_name} (not yet)
          </span>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3 rounded-[22px] border-2 border-line bg-white px-[18px] py-3.5">
        <div className="flex flex-col">
          <span className="text-[14px] font-extrabold">{closing ? "Wishlists close in" : msLeft !== null && msLeft <= 0 ? "Draw night is now!" : "Draw night in"}</span>
          <span className="mt-0.5 text-[12px] text-muted">
            {closing ? shortDateTime(pub!.wishlist_close_at!) + ", then draw night" : pub?.draw_at ? shortDateTime(pub.draw_at) : "Date coming soon"}
          </span>
        </div>
        <span className="font-heading text-[clamp(28px,10vw,40px)] font-bold tabular-nums">
          {timerMs === null ? "--:--:--" : timerMs <= 0 ? "Now!" : countdown(timerMs)}
        </span>
      </div>

      <p className="m-0 text-center text-[14px] font-extrabold leading-normal">
        On draw night, everyone opens the app at the same time.
        <br />
        <span className="text-[12px] font-bold text-muted">Set an alarm. {yuzu ? "Yuzu-kun" : "Mikkun"} will know if you&rsquo;re late.</span>
      </p>

      <PillLink to="/draw" className="mt-auto text-[17px]" sub={soon ? "It's starting!" : "Preview"}>
        {soon ? "Go to draw night" : "Peek at draw night"}
      </PillLink>
    </Screen>
  );
}
