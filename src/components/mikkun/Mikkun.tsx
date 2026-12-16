import { useId, useMemo } from "react";
import { YUZU_IMG, useYuzuMode } from "../../lib/yuzuMode";
import { MikkunArt } from "./MikkunArt";
import { MotionContext } from "./motionContext";
import { useReducedMotion } from "./useReducedMotion";
import {
  MIKKUN_LABELS,
  mikkunVals,
  type MikkunHair,
  type MikkunHat,
  type MikkunMood,
  type MikkunOutfit,
} from "./mikkunVals";

export type MikkunProps = {
  mood?: MikkunMood;
  /** Width and height in px. The artwork is a 200×200 viewBox and may draw outside it (flames, hat). */
  size?: number;
  /** "suit" (default) = Mikkun Claus, "suitScarf" = scarf instead of beard, "none" = plain mikan. */
  outfit?: MikkunOutfit;
  hat?: MikkunHat;
  /** Shown when the hat is off or he's evil. The flip uses "spiky". */
  hair?: MikkunHair;
  /** Force animation on/off. Default: off when the phone prefers reduced motion. */
  animated?: boolean;
  className?: string;
  /** Always draw Mikkun, even while Yuzu-kun has taken over (the suspension story). */
  real?: boolean;
};

// Dec 16: Mikkun's new soft look (stickers by Tayyab, public/mikkun). Each mood shows the closest
// sticker; the dramatic moods without a sticker (evil flip, crack, office worker) keep the drawing.
const STICKER_FOR: Partial<Record<MikkunMood, string>> = {
  cute: "wave", naughty: "wink", teary: "teary", sob: "teary", sorry: "bow", sus: "sideeye", angry: "sideeye",
  why: "confused", sleep: "sleep", boss: "joy", strain: "joy",
};

// While Mikkun is suspended (Dec 12), each mood shows the closest Yuzu-kun sticker.
const YUZU_FOR: Record<MikkunMood, string> = {
  cute: "smile", naughty: "ok", strain: "glasses", teary: "neutral", sus: "sideeye", crack: "sideeye", evil: "sideeye",
  why: "sideeye", sorry: "neutral", sleep: "neutral", angry: "sideeye", sob: "neutral", boss: "ok", shachiku: "neutral",
};

/**
 * Mikkun, the mascot. Every screen renders him through this one component,
 * so the artwork can be swapped here without touching any screen.
 */
export function Mikkun({ mood = "cute", size = 240, outfit = "suit", hat = "on", hair = "none", animated, className, real }: MikkunProps) {
  const yuzu = useYuzuMode() && !real;
  const reduced = useReducedMotion();
  const raw = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const v = useMemo(() => mikkunVals(mood, outfit, hat, hair), [mood, outfit, hat, hair]);
  const uid = (id: string) => `${id}-${raw}`;

  const sticker = !yuzu && outfit !== "none" && hat === "on" ? STICKER_FOR[v.mood] : undefined;
  if (sticker) {
    const move = animated ?? !reduced;
    return (
      <div className={className} style={{ width: size, height: size, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
        <img
          src={`${import.meta.env.BASE_URL}mikkun/${sticker}.webp`}
          alt={MIKKUN_LABELS[v.mood]}
          className={move ? "mk-bob" : undefined}
          style={{ width: "94%", height: "auto" }}
        />
      </div>
    );
  }
  if (yuzu) {
    return (
      <div className={className} style={{ width: size, height: size, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
        <img src={YUZU_IMG("yuzu-" + (YUZU_FOR[v.mood] ?? "neutral"))} alt="Yuzu-kun, Mikkun's strict little brother" style={{ width: "92%", height: "auto" }} />
      </div>
    );
  }
  return (
    <MotionContext.Provider value={animated ?? !reduced}>
      <div className={className} style={{ width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <MikkunArt v={v} uid={uid} label={MIKKUN_LABELS[v.mood]} />
      </div>
    </MotionContext.Provider>
  );
}
