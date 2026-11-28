import { createContext, useContext } from "react";
import type { Me, PublicState } from "../lib/api";

export type SessionStatus = "loading" | "need_invite" | "ready" | "offline";

export type Session = {
  status: SessionStatus;
  /** Name list, stage and dates. Needs the invite code. */
  pub: PublicState | null;
  /** The logged-in player, or null. */
  me: Me | null;
  /** Server clock minus phone clock, in ms (for synced countdowns). */
  clockOffset: number;
  /** Checks and remembers an invite code. Throws ApiError("bad_invite"). */
  submitInvite: (code: string) => Promise<void>;
  /** Stores a new session token and loads the player. */
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Reloads public state and the player. */
  refresh: () => Promise<void>;
};

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}

/** Server "now" in ms, using the measured clock offset. */
export function serverNow(s: Pick<Session, "clockOffset">): number {
  return Date.now() + s.clockOffset;
}
