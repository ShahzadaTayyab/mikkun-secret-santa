import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useSession } from "../app/sessionContext";
import { Mikkun, type MikkunMood } from "./mikkun";
import { useYuzuMode } from "../lib/yuzuMode";

/** A phone screen: sweet polka-dot background, 390px design width, full height. */
export function Screen({ children, className = "", style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <main
      className={`relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col gap-3.5 overflow-hidden px-5 pb-6 pt-[18px] ${className}`}
      style={style}
    >
      {children}
    </main>
  );
}

/** Top row: Back link, step bar, a right-side label, and the menu. */
export function Header({ back, step, right }: { back?: string | (() => void); step?: number; right?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-2">
      <div className="min-w-11">
        {typeof back === "string" && (
          <Link to={back} className="flex min-h-11 items-center text-[14px] font-extrabold text-muted no-underline">Back</Link>
        )}
        {typeof back === "function" && (
          <button onClick={back} className="flex min-h-11 items-center border-0 bg-transparent p-0 text-[14px] font-extrabold text-muted">Back</button>
        )}
      </div>
      {step ? <StepBar step={step} /> : <span />}
      <div className="flex items-center gap-1">
        {right}
        <Menu />
      </div>
    </div>
  );
}

export function StepBar({ step, of = 3 }: { step: number; of?: number }) {
  return (
    <div className="flex gap-1.5" role="img" aria-label={`Step ${step} of ${of}`}>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className="h-1.5 w-7 rounded-[3px]" style={{ background: i < step ? "#FF8A1F" : "#FFFFFF" }} />
      ))}
    </div>
  );
}

/** The menu on every screen: How it works, My wishlist, Admin, Log out. */
export function Menu({ dark = false }: { dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const { me, signOut } = useSession();
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const item = "flex min-h-12 w-full items-center rounded-xl px-3 text-left text-[16px] font-extrabold text-ink no-underline hover:bg-bg border-0 bg-transparent";
  return (
    <div ref={ref} className="relative">
      <button
        aria-label="Menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="grid size-11 place-items-center rounded-full border-2 bg-white/90 p-0"
        style={{ borderColor: dark ? "#FF2D55" : "#FFC0D3", background: dark ? "#1E0A0F" : undefined }}
      >
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <path d="M3 5h14M3 10h14M3 15h14" stroke={dark ? "#FFD7DE" : "#3A2117"} strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-[60] flex w-56 flex-col rounded-[18px] border-2 border-line bg-white p-1.5 shadow-[0_8px_24px_rgba(58,33,23,0.18)]">
          <Link to="/faq" className={item} onClick={() => setOpen(false)}>How it works</Link>
          {me && !me.drawn && <Link to="/wishlist" className={item} onClick={() => setOpen(false)}>My wishlist</Link>}
          {me?.is_admin && <Link to="/admin" className={item} onClick={() => setOpen(false)}>Santa HQ (admin)</Link>}
          {me && (
            <button
              className={item}
              onClick={async () => {
                setOpen(false);
                await signOut();
                navigate("/");
              }}
            >
              Log out ({me.first_name})
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Mikkun with a speech bubble next to him. */
export function MikkunSays({
  mood = "cute",
  size = 92,
  title,
  sub,
  tone = "sweet",
  className = "",
}: {
  mood?: MikkunMood;
  size?: number;
  title: ReactNode;
  sub?: ReactNode;
  tone?: "sweet" | "alarm";
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <Mikkun mood={mood} size={size} />
      <div
        className="relative flex-1 rounded-[20px] border-2 bg-white px-3.5 py-2.5"
        style={{ borderColor: tone === "alarm" ? "#E0102F" : "#FFC0D3" }}
      >
        <div className="font-heading text-[20px] font-semibold leading-tight" style={{ color: tone === "alarm" ? "#C40F2B" : undefined }}>
          {title}
        </div>
        {sub && <div className="text-[12px] text-muted">{sub}</div>}
      </div>
    </div>
  );
}

type PillProps = {
  children: ReactNode;
  sub?: ReactNode;
  disabled?: boolean;
  busy?: boolean;
  bg?: string;
  shadow?: string;
  className?: string;
};

function pillStyle(bg?: string, shadow?: string, disabled?: boolean): CSSProperties {
  return {
    ["--btn-bg" as string]: disabled ? "#FFC79A" : (bg ?? "#FF8A1F"),
    ["--btn-shadow" as string]: disabled ? "#F0A877" : (shadow ?? "#E8590C"),
  };
}

/** Big pill button (>= 56px, solid 5px shadow), with an optional second line. */
export function PillButton({ children, sub, disabled, busy, bg, shadow, className = "", onClick, type = "button" }: PillProps & { onClick?: () => void; type?: "button" | "submit" }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy}
      className={`btn-pill flex w-full flex-col items-center justify-center leading-[1.2] disabled:cursor-default ${className}`}
      style={pillStyle(bg, shadow, disabled)}
    >
      <span>{busy ? "One moment…" : children}</span>
      {sub && <span className="font-body text-[12px] font-bold">{sub}</span>}
    </button>
  );
}

export function PillLink({ children, sub, to, bg, shadow, className = "" }: PillProps & { to: string }) {
  return (
    <Link to={to} className={`btn-pill flex w-full flex-col items-center justify-center leading-[1.2] no-underline ${className}`} style={pillStyle(bg, shadow)}>
      <span>{children}</span>
      {sub && <span className="font-body text-[12px] font-bold">{sub}</span>}
    </Link>
  );
}

export function Card({ children, className = "", style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div className={`rounded-[24px] border-2 border-line bg-white ${className}`} style={style}>
      {children}
    </div>
  );
}

/** Full-screen centered Mikkun with a message (loading, offline, placeholders). */
export function MikkunMessage({ mood = "cute", title, sub, children }: { mood?: MikkunMood; title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <Screen className="items-center justify-center text-center">
      <div className="absolute right-5 top-[18px]">
        <Menu />
      </div>
      <Mikkun mood={mood} size={200} />
      <h1 className="m-0 font-heading text-[28px] font-bold leading-tight">{title}</h1>
      {sub && <p className="m-0 text-[15px] text-muted">{sub}</p>}
      {children && <div className="mt-2 flex w-full flex-col gap-3">{children}</div>}
    </Screen>
  );
}

/**
 * Shown whenever something fails (a screen can't load, the server is unreachable).
 * Tayyab's wording: "Mikkun is fixing something, try again". The error itself is
 * reported in the background by the code that hit it.
 */
export function MikkunFixing({ onRetry, sub }: { onRetry: () => void; sub?: ReactNode }) {
  const yuzu = useYuzuMode();
  return (
    <MikkunMessage mood="sorry" title={yuzu ? "Yuzu-kun is fixing something" : "Mikkun is fixing something"} sub={sub ?? "Gomen ne! Try again in a moment. Everything you saved is safe."}>
      <PillButton onClick={onRetry}>Try again</PillButton>
    </MikkunMessage>
  );
}
