import type { ReactNode } from "react";
import type { EvilFlip } from "./useEvilFlip";

/**
 * The screen-level effects of the flip, as in design/screens/Transform.dc.html:
 * red vignette (turn), scanlines (evil) and the white flash. Put it inside a
 * `position: relative; overflow: hidden` screen.
 */
export function EvilFlipLayers({ flip }: { flip: EvilFlip }) {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: "radial-gradient(circle at 50% 40%, transparent 26%, rgba(160,0,30,0.8) 100%)",
          opacity: flip.turning ? 1 : 0,
          transition: "opacity .8s ease-in",
        }}
      />
      {flip.evil && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1]"
          style={{ background: "repeating-linear-gradient(0deg, rgba(255,45,85,0.09) 0 2px, transparent 2px 5px)" }}
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-50 bg-white"
        style={{ opacity: flip.flash ? 1 : 0, transition: flip.reduced ? "opacity .25s" : "none" }}
      />
    </>
  );
}

/** The shout line: glitching Nosifer while evil, trembling "Ho… ho…" while turning. */
export function EvilShout({ flip, turnText = "Ho… ho…" }: { flip: EvilFlip; turnText?: ReactNode }) {
  return (
    <div className="relative z-[3] flex h-[70px] items-center justify-center" aria-live="assertive">
      {flip.evil && (
        <p
          className="mk-glitch m-0 whitespace-nowrap text-center font-evil leading-none text-blood"
          // 46px as designed at 390px wide; shrinks so longer shouts and 360px phones stay on one line.
          style={{ fontSize: `min(46px, calc((min(100vw, 390px) - 64px) / ${(flip.shout.length * 0.92).toFixed(2)}))` }}
        >
          {flip.shout}
        </p>
      )}
      {flip.turning && (
        <p className="mk-tremble m-0 font-heading text-[30px] font-semibold text-[#B3122E]">{turnText}</p>
      )}
    </div>
  );
}

/**
 * Mikkun with the flip applied: tremble, head jerk, scale and the hat popping off.
 * `size` matches the Mikkun size; children is the <Mikkun> itself. `bare` drops the extra
 * room above him (for screens that place the shout themselves).
 */
export function FlipMikkunFrame({ flip, size, bare = false, children }: { flip: EvilFlip; size: number; bare?: boolean; children: ReactNode }) {
  return (
    <div className={`${flip.mkClass} relative z-[2] flex flex-none items-center justify-center`} style={{ height: bare ? size : size + 70 }}>
      <div style={{ transform: `scale(${flip.scale})`, transition: "transform .4s cubic-bezier(.2,1.4,.4,1)" }}>
        <div className={`${flip.flipClass} relative`} style={{ width: size, height: size }}>
          {children}
          {flip.turning && (
            <svg viewBox="0 0 200 200" width={size} height={size} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
              <g className="mk-fall-hat">
                <path d="M56 54 Q82 -10 150 20 Q162 27 152 36 L138 52 Z" fill="#E5384F" />
                <circle cx="155" cy="25" r="12" fill="#FFFFFF" />
                <g fill="#FFFFFF" transform="rotate(-7 100 50)">
                  <circle cx="56" cy="50" r="8" /><circle cx="70" cy="48" r="8.5" /><circle cx="85" cy="47" r="8.5" />
                  <circle cx="100" cy="47" r="8.5" /><circle cx="115" cy="47" r="8.5" /><circle cx="130" cy="48" r="8.5" />
                  <circle cx="144" cy="50" r="8" />
                </g>
              </g>
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}
