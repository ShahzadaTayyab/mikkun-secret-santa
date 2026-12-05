import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useSession } from "../app/sessionContext";
import { isStaging } from "../lib/build";

// Tour (staging only): people the organizer gave tour access (person drawer in Santa HQ)
// get a floating "Tour" button that walks through every screen in order, so someone
// can see the whole flow without the admin page. Screens not built yet say so.

const STOPS: { path: string; name: string; note?: string }[] = [
  { path: "/teaser", name: "Front page", note: "Tap Mikkun 5 times" },
  { path: "/join", name: "Join", note: "Type your name, set a PIN" },
  { path: "/wishlist", name: "Wishlist", note: "3 to 5 wishes, ¥3,000 max" },
  { path: "/deal", name: "Mikkun's secret deal", note: "Try both answers" },
  { path: "/waiting", name: "Waiting room", note: "Mikans pile up" },
  { path: "/draw", name: "Draw night", note: "Countdown, then the draw" },
  { path: "/box", name: "Your box", note: "Tap it 3 times (after the draw)" },
  { path: "/faq", name: "How it works", note: "FAQ" },
  { path: "/dev/mikkun", name: "All of Mikkun's moods", note: "Including his evil form" },
];

export function TourBar() {
  const { me } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  if (!isStaging || !me?.can_tour) return null;

  const at = STOPS.findIndex((s) => s.path === pathname);
  const go = (i: number) => {
    setOpen(false);
    navigate(STOPS[(i + STOPS.length) % STOPS.length].path);
  };

  return (
    <div className="fixed bottom-[96px] right-3 z-[900] flex flex-col items-end gap-2">
      {open && (
        <div className="mk-rise w-[min(300px,86vw)] rounded-[20px] border-2 border-ink bg-white p-2 shadow-[0_6px_0_#3A2117]" role="menu" aria-label="Tour stops">
          <div className="px-2 pb-1 pt-1 text-[12px] font-extrabold uppercase tracking-wide text-muted">Tour: every screen</div>
          {STOPS.map((s, i) => (
            <button
              key={s.path}
              role="menuitem"
              onClick={() => go(i)}
              className="flex w-full items-center justify-between gap-2 rounded-xl border-0 px-2 py-2 text-left text-ink"
              style={{ background: i === at ? "#FFE6EF" : "transparent" }}
            >
              <span className="text-[14px] font-extrabold">{i + 1}. {s.name}</span>
              <span className="shrink-0 text-[11px] text-muted">{s.note}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-1 rounded-full border-2 border-ink bg-ribbon p-1 shadow-[0_4px_0_#3A2117]">
        <button onClick={() => go(at < 0 ? 0 : at - 1)} aria-label="Previous screen" className="grid size-10 place-items-center rounded-full border-0 bg-white text-[16px] font-extrabold text-ink">‹</button>
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-h-10 rounded-full border-0 bg-transparent px-2 text-[13px] font-extrabold text-ink">
          Tour {at >= 0 ? `${at + 1}/${STOPS.length}` : ""}
        </button>
        <button onClick={() => go(at + 1)} aria-label="Next screen" className="grid size-10 place-items-center rounded-full border-0 bg-white text-[16px] font-extrabold text-ink">›</button>
      </div>
    </div>
  );
}
