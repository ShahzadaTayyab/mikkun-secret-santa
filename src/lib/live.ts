// Draw night live sync. Supabase Realtime Broadcast (never postgres_changes: every table
// has RLS with no policies) carries one signal, "drawn", sent by Santa HQ right after the
// draw. Presence counts who's online. Screens also poll get_public_state as a fallback,
// so a phone that misses the broadcast (bad signal, in-app browser) still gets there.
// Nothing here can throw or block anything.
import { useEffect, useState } from "react";
import { deviceId } from "./device";
import { supabase } from "./supabase";

const CHANNEL = "mikkun-draw-night";

/** Joins the draw night channel. Calls onDrawn when Santa HQ says the draw is done. */
export function useDrawLive(onDrawn: () => void): { online: number | null } {
  const [online, setOnline] = useState<number | null>(null);
  useEffect(() => {
    if (!supabase) return;
    const sb = supabase;
    let ch: ReturnType<typeof sb.channel> | null = null;
    try {
      ch = sb.channel(CHANNEL, { config: { broadcast: { self: false }, presence: { key: deviceId() } } });
      ch.on("broadcast", { event: "drawn" }, () => onDrawn())
        .on("presence", { event: "sync" }, () => {
          try {
            setOnline(Object.keys(ch!.presenceState()).length);
          } catch {
            /* ignore */
          }
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") void ch!.track({ at: Date.now() }).catch(() => {});
        });
    } catch {
      /* realtime unavailable: polling still works */
    }
    return () => {
      if (ch) void sb.removeChannel(ch).catch(() => {});
    };
  }, [onDrawn]);
  return { online };
}

/** Santa HQ calls this right after the draw. Fire-and-forget. */
export function announceDrawn(): void {
  try {
    if (!supabase) return;
    const sb = supabase;
    const ch = sb.channel(CHANNEL);
    ch.subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      void ch
        .send({ type: "broadcast", event: "drawn", payload: { at: Date.now() } })
        .catch(() => {})
        .finally(() => window.setTimeout(() => void sb.removeChannel(ch).catch(() => {}), 1500));
    });
    window.setTimeout(() => void sb.removeChannel(ch).catch(() => {}), 10_000);
  } catch {
    /* never throws */
  }
}

/** Calls fn every `ms` while `on` is true (and once when the tab comes back). */
export function usePoll(fn: () => void, ms: number, on = true): void {
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(fn, ms);
    const back = () => document.visibilityState === "visible" && fn();
    document.addEventListener("visibilitychange", back);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", back);
    };
  }, [fn, ms, on]);
}
