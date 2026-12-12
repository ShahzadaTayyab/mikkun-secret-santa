import { useSyncExternalStore } from "react";

// Dec 12 (Tayyab): Mikkun is suspended and his brother Yuzu-kun runs the app. While the
// server setting 'mikkun_sentence' is on, every <Mikkun> renders as Yuzu-kun instead.
// YuzuSwitch (app/YuzuSwitch.tsx) keeps this in step with the server.

let on = false;
const listeners = new Set<() => void>();

export function setYuzuMode(next: boolean) {
  if (next === on) return;
  on = next;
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

export const YUZU_IMG = (name: string) => `${import.meta.env.BASE_URL}yuzu/${name}.webp`;
