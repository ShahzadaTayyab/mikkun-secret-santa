import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, type Me, type PublicState } from "../lib/api";
import { errorCode } from "../lib/errors";
import { storage } from "../lib/storage";
import { SessionContext, type Session, type SessionStatus } from "./sessionContext";

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>("loading");
  const [pub, setPub] = useState<PublicState | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [clockOffset, setClockOffset] = useState(0);

  const loadMe = useCallback(async () => {
    if (!storage.token()) {
      setMe(null);
      return;
    }
    try {
      const m = await api.me();
      setMe(m);
      setClockOffset(new Date(m.server_now).getTime() - Date.now());
    } catch (e) {
      if (errorCode(e) === "not_logged_in") {
        storage.setToken(null);
        setMe(null);
      } else throw e;
    }
  }, []);

  const refresh = useCallback(async () => {
    const invite = storage.invite();
    if (!invite) {
      setStatus("need_invite");
      return;
    }
    try {
      const p = await api.publicState(invite);
      setPub(p);
      setClockOffset(new Date(p.server_now).getTime() - Date.now());
      await loadMe();
      setStatus("ready");
    } catch (e) {
      if (errorCode(e) === "bad_invite") {
        storage.setInvite(null);
        setStatus("need_invite");
      } else {
        setStatus((s) => (s === "ready" ? s : "offline"));
      }
    }
  }, [loadMe]);

  // First load, and again whenever the app comes back to the foreground.
  useEffect(() => {
    void refresh();
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  const submitInvite = useCallback(
    async (code: string) => {
      const p = await api.publicState(code); // throws bad_invite
      storage.setInvite(code);
      setPub(p);
      await loadMe().catch(() => {});
      setStatus("ready");
    },
    [loadMe],
  );

  const signIn = useCallback(
    async (token: string) => {
      storage.setToken(token);
      await loadMe();
      setPub(await api.publicState());
    },
    [loadMe],
  );

  const signOut = useCallback(async () => {
    await api.logout().catch(() => {});
    storage.setToken(null);
    setMe(null as Me | null);
  }, []);

  const value = useMemo<Session>(
    () => ({ status, pub, me, clockOffset, submitInvite, signIn, signOut, refresh }),
    [status, pub, me, clockOffset, submitInvite, signIn, signOut, refresh],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
