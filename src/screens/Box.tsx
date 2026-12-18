import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { useSession } from "../app/sessionContext";
import { Mikkun, type MikkunMood } from "../components/mikkun";
import { Menu, MikkunFixing, MikkunMessage, PillLink, Screen } from "../components/ui";
import { api } from "../lib/api";
import { useYuzuMode } from "../lib/yuzuMode";

// 7 Unwrap (design/screens/Reveal.dc.html). Tap the box 3 times: it shakes, the lid flies
// off, confetti, and the tag with your person's name drops in. The name comes from
// open_my_box on the third tap (that also marks the box opened for Santa HQ). If the box
// was opened before, get_my_person gives the name and the box can be replayed.

const NAGS: [string, string, MikkunMood][] = [
  ["Open it already~", "Onegai~", "cute"],
  ["Taped up tight…", "Hmm…", "sus"],
  ["ONE MORE!", "Ganbatte!!", "teary"],
];
// Dec 12: Yuzu-kun's version while Mikkun is suspended.
const YUZU_NAGS: [string, string, MikkunMood][] = [
  ["Open it.", "Today, please.", "cute"],
  ["Tape. Very secure.", "Hmm.", "sus"],
  ["One more.", "Focus.", "strain"],
];
const COLORS = ["#FFD84D", "#FF4F7B", "#FFFFFF", "#FF8A1F", "#8FD3FF", "#43B26B"];
const BITS = Array.from({ length: 24 }, (_, i) => ({
  x: (i * 37) % 100, w: 6 + (i % 4) * 2, h: 4 + (i % 3) * 3, c: COLORS[i % COLORS.length],
  t: (2.4 + (i % 5) * 0.5).toFixed(1), d: ((i * 0.23) % 2.2).toFixed(2),
}));

export function Box() {
  const { me, pub, refresh } = useSession();
  const yuzu = useYuzuMode();
  // Dec 18: the waiting room sends you here when either copy says drawn; trust either here too,
  // or a stale "me" bounces between the two screens (Sierra hit that loop). Then refresh "me".
  const drawn = Boolean(me?.drawn || pub?.drawn);
  useEffect(() => {
    if (pub?.drawn && !me?.drawn) void refresh();
  }, [pub?.drawn, me?.drawn, refresh]);
  const [taps, setTaps] = useState(0);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  // Opened before: fetch the name now, so a replay works and the tag is ready.
  useEffect(() => {
    if (!me?.drawn || !me.box_opened) return;
    api.myPerson().then((p) => setName(p.first_name), () => setFailed(true));
  }, [me?.drawn, me?.box_opened]);

  if (!drawn) return <Navigate to="/waiting" replace />;
  if (failed) {
    return (
      <MikkunFixing
        onRetry={() => {
          setFailed(false);
          setTaps(0);
          setOpen(false);
          void refresh();
        }}
      />
    );
  }

  const tap = async () => {
    if (open || busy) return;
    const n = taps + 1;
    navigator.vibrate?.(30);
    if (n < 3) return setTaps(n);
    setTaps(3);
    if (name) return setOpen(true);
    setBusy(true);
    try {
      const r = await api.openMyBox();
      setName(r.first_name);
      setOpen(true);
      void refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const left = Math.max(0, 3 - taps);
  const nag = (yuzu ? YUZU_NAGS : NAGS)[Math.min(taps, 2)];

  if (open && !name) return <MikkunMessage mood="naughty" title="Unwrapping…" />;

  return (
    <Screen className="gap-2.5">
      {open && (
        <>
          <div
            aria-hidden="true"
            className="mk-rays pointer-events-none absolute -left-[255px] -top-[120px] size-[900px] rounded-full"
            style={{
              background: "repeating-conic-gradient(rgba(255,216,77,0.55) 0 8deg, transparent 8deg 22deg)",
              WebkitMask: "radial-gradient(closest-side, #000 12%, transparent)",
              mask: "radial-gradient(closest-side, #000 12%, transparent)",
            }}
          />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[8] overflow-hidden">
            {BITS.map((b, i) => (
              <span
                key={i}
                className="mk-bit absolute top-0 rounded-sm"
                style={{ left: b.x + "%", width: b.w, height: b.h, background: b.c, animationDuration: b.t + "s", animationDelay: b.d + "s" }}
              />
            ))}
          </div>
        </>
      )}

      <div className="relative z-[2] flex items-start justify-between">
        <span className="w-11" />
        <div className="text-center">
          <h1 className="m-0 font-heading text-[32px] font-bold leading-[1.1]">{open ? "TA-DA!" : "Your person is in here!"}</h1>
          <p className="m-0 mt-0.5 text-[13px] text-muted">{open ? "Sugoi!" : "Only you can open this box."}</p>
        </div>
        <Menu />
      </div>

      <div className="relative z-[3] mx-auto h-[470px] w-[350px] max-w-full flex-none">
        {open && (
          <div className="mk-tag absolute left-[75px] top-16 w-[200px]">
            <div aria-hidden="true" className="absolute -top-16 left-[99px] h-[84px] w-0.5" style={{ background: "linear-gradient(transparent, #C9952A 40%)" }} />
            <div
              className="relative px-3 pb-5 pt-11 text-center text-ink"
              style={{
                background: "repeating-linear-gradient(100deg, rgba(120,80,30,0.08) 0 2px, transparent 2px 7px), #E9C995",
                clipPath: "polygon(24% 0, 76% 0, 100% 16%, 100% 100%, 0 100%, 0 16%)",
              }}
            >
              <div aria-hidden="true" className="absolute left-[92px] top-3 size-4 rounded-full bg-bg shadow-[0_0_0_3px_#B88E55]" />
              <div className="text-[13px] font-extrabold">You&rsquo;re Secret Santa for</div>
              <div className="break-words font-tag text-[clamp(40px,14vw,60px)] leading-[1.05] text-[#B3122E]">{name}</div>
              <div className="mt-1 text-[12px] font-extrabold text-[#6E4A2E]">Keep it secret!</div>
            </div>
          </div>
        )}
        <button
          onClick={() => void tap()}
          aria-label={open ? "Opened gift box" : "Gift box, tap to open"}
          className="absolute left-[65px] top-[90px] w-[220px] border-0 bg-transparent p-0"
          style={{ transform: open ? "translateY(176px) scale(.66)" : "none", transition: "transform .8s cubic-bezier(.2,.8,.2,1)" }}
        >
          <span key={taps} className={`block ${taps > 0 && !open ? (taps % 2 ? "mk-box-a" : "mk-box-b") : ""}`} style={{ transformOrigin: "50% 90%" }}>
            <svg className={open ? "mk-fly" : ""} viewBox="0 0 220 70" width="220" height="70" aria-hidden="true" style={{ display: "block", position: "relative", zIndex: 2, marginBottom: -6 }}>
              <ellipse cx="88" cy="22" rx="24" ry="13" fill="#FFD84D" transform="rotate(-24 88 22)" />
              <ellipse cx="132" cy="22" rx="24" ry="13" fill="#FFD84D" transform="rotate(24 132 22)" />
              <ellipse cx="88" cy="22" rx="12" ry="6" fill="#F2B800" transform="rotate(-24 88 22)" />
              <ellipse cx="132" cy="22" rx="12" ry="6" fill="#F2B800" transform="rotate(24 132 22)" />
              <rect x="4" y="32" width="212" height="36" rx="10" fill="#FF6B91" />
              <rect x="4" y="32" width="212" height="6" rx="3" fill="#FFFFFF" opacity="0.35" />
              <rect x="98" y="32" width="24" height="36" fill="#FFD84D" />
              <circle cx="110" cy="34" r="11" fill="#F2B800" />
            </svg>
            <svg viewBox="0 0 220 150" width="220" height="150" aria-hidden="true" style={{ display: "block" }}>
              <rect x="14" y="0" width="192" height="146" rx="10" fill="#FF4F7B" />
              <rect x="14" y="0" width="192" height="12" fill="#000000" opacity="0.14" />
              <g fill="#FFFFFF" opacity="0.35"><circle cx="40" cy="34" r="5" /><circle cx="70" cy="90" r="5" /><circle cx="160" cy="40" r="5" /><circle cx="182" cy="112" r="5" /><circle cx="44" cy="124" r="5" /><circle cx="150" cy="96" r="4" /></g>
              <rect x="98" y="0" width="24" height="146" fill="#FFD84D" />
            </svg>
          </span>
        </button>
        {!open && (
          <>
            <div className="absolute inset-x-0 top-[346px] flex flex-col items-center gap-2">
              <span className="rounded-full border-2 border-line bg-white px-[18px] py-2 font-heading text-[20px] font-bold">
                {busy ? "Opening…" : `${left} more ${left === 1 ? "tap" : "taps"}!`}
              </span>
              <span className="text-[12px] text-muted">Tap the box. Hard.</span>
            </div>
            {me?.new_person && (
              <div className="mk-rise absolute inset-x-0 top-[424px] mx-auto w-[300px] max-w-full rounded-2xl border-2 border-strawberry bg-white px-3 py-2 text-center">
                <div className="font-heading text-[16px] font-semibold">Plot twist! Your person had to drop out.</div>
                <div className="text-[12px] text-muted">{yuzu ? "So Yuzu-kun found you a new one. Open it." : "So Mikkun found you a new one. Open it~"}</div>
              </div>
            )}
            <div className="absolute -right-1.5 top-0 flex items-start">
              <div className="mt-2 rounded-2xl border-2 border-line bg-white px-2.5 py-1.5">
                <div className="text-[13px] font-extrabold">{nag[0]}</div>
                <div className="text-[10px] text-muted">{nag[1]}</div>
              </div>
              <Mikkun mood={nag[2]} size={84} />
            </div>
          </>
        )}
      </div>

      {open && (
        <div className="mk-rise relative z-[9] mt-auto flex flex-col gap-2.5">
          <div className="flex items-center justify-center gap-1.5">
            <Mikkun mood="cute" size={70} />
            <div className="rounded-2xl border-2 border-line bg-white px-3 py-1.5">
              <div className="font-heading text-[18px] font-semibold">Shh… it&rsquo;s a secret.</div>
              <div className="text-[11px] text-muted">{yuzu ? "Yuzu-kun saw nothing. Professionally." : "Mikkun saw nothing."}</div>
            </div>
          </div>
          <PillLink to="/person" className="font-heading text-[20px]">See {name}&rsquo;s wishlist</PillLink>
          <button
            onClick={() => {
              setTaps(0);
              setOpen(false);
            }}
            className="min-h-11 border-0 bg-transparent text-[13px] font-extrabold text-muted underline"
          >
            Replay
          </button>
        </div>
      )}
    </Screen>
  );
}
