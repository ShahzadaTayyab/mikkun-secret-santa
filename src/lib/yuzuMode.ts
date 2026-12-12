import { useSyncExternalStore } from "react";

// Dec 12 (Tayyab): Mikkun is suspended and his brother Yuzu-kun runs the app. While the
// server setting 'mikkun_sentence' is on, every <Mikkun> renders as Yuzu-kun instead.
// YuzuSwitch (app/YuzuSwitch.tsx) keeps this in step with the server.

let on = false;
const listeners = new Set<() => void>();

export function setYuzuMode(next: boolean) {
  if (next === on) return;
  on = next;
  // Yellow theme while Yuzu-kun is in charge (index.css html.yuzu).
  document.documentElement.classList.toggle("yuzu", next);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next ? "#FFF6CF" : "#FFE6EF");
  listeners.forEach((l) => l());
}

export function useYuzuMode(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => on,
    () => false,
  );
}

import type { PokeState } from "./api";

/** Mikkun is back: the petition passed and the draw is done (or HQ reinstated him). */
export const mikkunBack = (s: Pick<PokeState, "sentence" | "passed" | "drawn">) =>
  s.sentence === "reinstated" || (Boolean(s.passed) && s.drawn);

export const YUZU_IMG = (name: string) => `${import.meta.env.BASE_URL}yuzu/${name}.webp`;
