import { useEffect } from "react";
import { api } from "../lib/api";
import { setYuzuMode } from "../lib/yuzuMode";
import { useSession } from "./sessionContext";

/** Turns Yuzu-kun mode on or off from the server switch, on load and every 2 minutes. */
export function YuzuSwitch() {
  const { me } = useSession();
  const loggedIn = Boolean(me);
  useEffect(() => {
    if (!loggedIn) return;
    let alive = true;
    const load = () =>
      api.mikkunPokes()
        .then((s) => alive && setYuzuMode(s.sentence === "appeal"))   // "reinstated": Mikkun is back
        .catch(() => {});   // no switch on this database: Mikkun stays
    void load();
    const t = window.setInterval(load, 120_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [loggedIn]);
  return null;
}
