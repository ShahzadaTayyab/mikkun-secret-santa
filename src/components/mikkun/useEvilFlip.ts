import { useCallback, useEffect, useRef, useState } from "react";
import { playEvilSound, vibrate } from "./evilSound";
import { useReducedMotion } from "./useReducedMotion";
import type { MikkunHat, MikkunMood } from "./mikkunVals";

/**
 * The evil flip, used for every punchline (timing from design/screens/Transform.dc.html):
 *   0.0–0.9 s  "turn":  mood crack, head jerk, hat pops off, spiky hair, cracks, red vignette. "Ho… ho…"
 *   0.9 s      white flash for 120 ms
 *   0.9–3.7 s  "evil":  Mikrampus. Scale 1.22–1.25, screen shake, scanlines, glitch shout, bass drop + laugh, vibrate
 *   3.7 s      "after": back to cute, hat on. The screen shows its follow-up line.
 */
export type EvilFlipPhase = "idle" | "turn" | "evil" | "after";

export const FLIP_TIMING = { evilAt: 900, flashMs: 120, doneAt: 3700 } as const;

const FIRST_SHOUT = "HO HO HO";
const FLIPPED_KEY = "mk-has-flipped";

function hasFlippedBefore(): boolean {
  try {
    return localStorage.getItem(FLIPPED_KEY) === "1";
  } catch {
    return false;
  }
}
function rememberFlipped() {
  try {
    localStorage.setItem(FLIPPED_KEY, "1");
  } catch {
    /* private mode: fine, the next flip just says HO HO HO again */
  }
}

export type EvilFlipOptions = {
  /** Play the bass drop + laugh (needs a tap first on iOS). Default true. */
  sound?: boolean;
  onEvil?: () => void;
  onDone?: () => void;
};

export function useEvilFlip({ sound = true, onEvil, onDone }: EvilFlipOptions = {}) {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<EvilFlipPhase>("idle");
  const [flash, setFlash] = useState(false);
  const [shout, setShout] = useState(FIRST_SHOUT);
  const timers = useRef<number[]>([]);
  const cbs = useRef({ onEvil, onDone, sound });
  useEffect(() => {
    cbs.current = { onEvil, onDone, sound };
  });

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  useEffect(() => clear, []);

  const playing = phase === "turn" || phase === "evil";

  /** Start the flip. `stepShout` is used from the second flip on; the very first one always shouts HO HO HO. */
  const play = useCallback((stepShout?: string) => {
    if (timers.current.length) return; // already running
    setShout(!hasFlippedBefore() || !stepShout ? FIRST_SHOUT : stepShout);
    rememberFlipped();
    setPhase("turn");
    const at = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
    at(FLIP_TIMING.evilAt, () => {
      setPhase("evil");
      setFlash(true);
      if (cbs.current.sound) playEvilSound();
      vibrate([60, 40, 160, 60, 260]);
      cbs.current.onEvil?.();
    });
    at(FLIP_TIMING.evilAt + FLIP_TIMING.flashMs, () => setFlash(false));
    at(FLIP_TIMING.doneAt, () => {
      setPhase("after");
      timers.current = [];
      cbs.current.onDone?.();
    });
  }, []);

  const reset = useCallback(() => {
    clear();
    setFlash(false);
    setPhase("idle");
  }, []);

  const evil = phase === "evil";
  const turning = phase === "turn";

  return {
    phase,
    playing,
    evil,
    turning,
    flash,
    shout,
    reduced,
    play,
    reset,
    /** Props for <Mikkun>. */
    mikkun: {
      mood: (evil ? "evil" : turning ? "crack" : "cute") as MikkunMood,
      hat: (evil || turning ? "off" : "on") as MikkunHat,
      hair: "spiky" as const,
    },
    /** Scale for the wrapper around Mikkun (no zoom with reduced motion). */
    scale: reduced ? 1 : evil ? 1.22 : turning ? 1.08 : 1,
    /** Class for the whole screen (shake), Mikkun's box (tremble) and his head (jerk). */
    rootClass: evil ? "mk-shake" : "",
    mkClass: turning ? "mk-tremble" : "",
    flipClass: turning ? "mk-headflip" : "",
    /** Sweet or scary background. */
    scary: evil,
  };
}

export type EvilFlip = ReturnType<typeof useEvilFlip>;
